// SPDX-License-Identifier: AGPL-3.0-or-later

import {DISCORD_ISSUER} from '@app/api/auth/services/DiscordSso';
import {SsoIdentityRepository} from '@app/api/auth/services/SsoIdentityRepository';
import {
	createChannelID,
	createMessageID,
	createRoleID,
	createUserID,
	type GuildID,
	type UserID,
} from '@app/api/BrandedTypes';
import type {ChannelRepository} from '@app/api/channel/ChannelRepository';
import {parseOAuthConnectionIdentifier} from '@app/api/connection/ConnectionProviders';
import type {ConnectionService} from '@app/api/connection/ConnectionService';
import {DiscordClaimRepository, parseClaimRoleIds} from '@app/api/guild/repositories/DiscordClaimRepository';
import type {GuildService} from '@app/api/guild/services/GuildService';
import type {InstanceConfigRepository} from '@app/api/instance/InstanceConfigRepository';
import {Logger} from '@app/api/Logger';
import type {RequestCache} from '@app/api/middleware/RequestCacheMiddleware';
import type {AuthSession} from '@app/api/models/AuthSession';
import type {User} from '@app/api/models/User';
import type {UserService} from '@app/api/user/services/UserService';
import {APIErrorCodes} from '@fluxer/constants/src/ApiErrorCodes';
import {Permissions} from '@fluxer/constants/src/ChannelConstants';
import {ConnectionTypes} from '@fluxer/constants/src/ConnectionConstants';
import {ConflictError} from '@fluxer/errors/src/domains/core/ConflictError';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';
import {NotFoundError} from '@fluxer/errors/src/domains/core/NotFoundError';
import type {
	DiscordClaimExecuteRequest,
	DiscordClaimExecuteResponse,
	DiscordClaimImportRequest,
	DiscordClaimImportResponse,
	DiscordClaimStatusResponse,
} from '@fluxer/schema/src/domains/guild/DiscordClaimSchemas';
import {GlobalNameType} from '@fluxer/schema/src/primitives/UserValidators';

const DISCORD_PROVIDER_ID = 'discord';
const REATTRIBUTE_CONCURRENCY = 16;
const MAX_AVATAR_DOWNLOAD_BYTES = 2 * 1024 * 1024;
const AVATAR_FETCH_TIMEOUT_MS = 8_000;
const ALLOWED_DISCORD_AVATAR_HOSTS = new Set(['cdn.discordapp.com', 'media.discordapp.net']);

export interface DiscordClaimServiceDeps {
	guildService: GuildService;
	channelRepository: ChannelRepository;
	connectionService: ConnectionService;
	instanceConfigRepository: InstanceConfigRepository;
	userService: UserService;
	repository?: DiscordClaimRepository;
	identities?: Pick<SsoIdentityRepository, 'listForUser'>;
}

function isAllowedDiscordAvatarUrl(raw: string): boolean {
	const parsed = URL.parse(raw);
	return parsed !== null && parsed.protocol === 'https:' && ALLOWED_DISCORD_AVATAR_HOSTS.has(parsed.hostname);
}

async function fetchDiscordAvatarAsDataUri(avatarUrl: string): Promise<string | null> {
	if (!isAllowedDiscordAvatarUrl(avatarUrl)) return null;
	try {
		const response = await fetch(avatarUrl, {signal: AbortSignal.timeout(AVATAR_FETCH_TIMEOUT_MS)});
		if (!response.ok) return null;
		const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
		if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(contentType)) return null;
		const buffer = Buffer.from(await response.arrayBuffer());
		if (buffer.byteLength === 0 || buffer.byteLength > MAX_AVATAR_DOWNLOAD_BYTES) return null;
		return `data:${contentType};base64,${buffer.toString('base64')}`;
	} catch (error) {
		Logger.warn({error, avatarUrl}, 'Failed to download Discord avatar during claim');
		return null;
	}
}

export class DiscordClaimService {
	private readonly repository: DiscordClaimRepository;

	constructor(private readonly deps: DiscordClaimServiceDeps) {
		this.repository = deps.repository ?? new DiscordClaimRepository();
	}

	private async resolveVerifiedDiscordUserId(userId: UserID): Promise<string | null> {
		const identities = await (this.deps.identities ?? new SsoIdentityRepository()).listForUser(userId);
		const discord = identities.filter((identity) => identity.provider_id === DISCORD_ISSUER);
		if (discord.length > 0) {
			const subject = discord[0]?.subject;
			return discord.length === 1 && subject && /^[1-9]\d{14,19}$/.test(subject) ? subject : null;
		}
		const connections = await this.deps.connectionService.getConnectionsForUser(userId);
		for (const connection of connections) {
			if (!connection.verified || connection.connection_type !== ConnectionTypes.OAUTH) continue;
			const parsed = parseOAuthConnectionIdentifier(connection.identifier);
			if (parsed?.providerId.toLowerCase() === DISCORD_PROVIDER_ID && /^\d{15,25}$/.test(parsed.subject)) {
				return parsed.subject;
			}
		}
		return null;
	}

	private async isDiscordProviderAvailable(): Promise<boolean> {
		const index = await this.deps.instanceConfigRepository.getConnectionProviderIndex();
		const entry = index.get(DISCORD_PROVIDER_ID);
		return Boolean(entry?.provider.enabled);
	}

	async importClaims(params: {
		userId: UserID;
		guildId: GuildID;
		data: DiscordClaimImportRequest;
	}): Promise<DiscordClaimImportResponse> {
		const {userId, guildId, data} = params;
		const {checkPermission, canManageRoles} = await this.deps.guildService.getGuildAuthenticated({userId, guildId});
		await checkPermission(Permissions.MANAGE_GUILD);

		const guildRoles = await this.deps.guildService.roles.listRoles({userId, guildId});
		const validRoleIds = new Set(guildRoles.filter((role) => role.id !== guildId.toString()).map((role) => role.id));

		// Only keep roles the importer could hand out themselves (owner, or MANAGE_ROLES and strictly below
		// their highest role), so MANAGE_GUILD alone cannot stage a role escalation through the claim flow.
		const assignableRoleIds = new Set<string>();
		const requestedRoleIds = new Set(data.entries.flatMap((entry) => entry.role_ids));
		for (const roleId of requestedRoleIds) {
			if (!validRoleIds.has(roleId)) continue;
			if (await canManageRoles(userId, createRoleID(BigInt(roleId)))) {
				assignableRoleIds.add(roleId);
			}
		}

		let importedMessages = 0;
		for (const entry of data.entries) {
			const filteredRoleIds = entry.role_ids.filter((roleId) => assignableRoleIds.has(roleId));
			const messages = entry.messages.map((ref) => ({
				channelId: ref.channel_id,
				messageId: ref.message_id,
			}));
			const {totalMessages} = await this.repository.upsertClaim({
				guildId,
				discordUserId: entry.discord_user_id,
				username: entry.username,
				displayName: entry.display_name ?? null,
				nick: entry.nick ?? null,
				roleIds: filteredRoleIds,
				rolesImportedByUserId: userId,
				joinedAt: entry.joined_at ?? null,
				avatarUrl: entry.avatar_url ?? null,
				avatarData: entry.avatar_data ?? null,
				messages,
				replaceMessages: data.replace_messages === true,
			});
			importedMessages += totalMessages;
		}
		await this.repository.refreshGuildMeta(guildId);
		return {
			guild_id: guildId.toString(),
			imported_entries: data.entries.length,
			imported_messages: importedMessages,
		};
	}

	async getClaimStatus(params: {userId: UserID; guildId: GuildID}): Promise<DiscordClaimStatusResponse> {
		const {userId, guildId} = params;
		await this.deps.guildService.getGuildAuthenticated({userId, guildId});

		const meta = await this.repository.getGuildMeta(guildId);
		const discordProviderAvailable = await this.isDiscordProviderAvailable();
		if (!meta?.enabled) {
			return {
				enabled: false,
				discord_provider_available: discordProviderAvailable,
				discord_connected: false,
				discord_user_id: null,
				claim: null,
			};
		}

		const discordUserId = await this.resolveVerifiedDiscordUserId(userId);
		if (!discordUserId) {
			return {
				enabled: true,
				discord_provider_available: discordProviderAvailable,
				discord_connected: false,
				discord_user_id: null,
				claim: null,
			};
		}

		const claim = await this.repository.getClaim(guildId, discordUserId);
		if (!claim) {
			return {
				enabled: true,
				discord_provider_available: discordProviderAvailable,
				discord_connected: true,
				discord_user_id: discordUserId,
				claim: null,
			};
		}

		const guildRoles = await this.deps.guildService.roles.listRoles({userId, guildId});
		const roleById = new Map(guildRoles.map((role) => [role.id, role.name]));
		const roleIds = parseClaimRoleIds(claim.role_ids_json).filter(
			(roleId) => roleId !== guildId.toString() && roleById.has(roleId),
		);
		const roleNames = roleIds.map((roleId) => roleById.get(roleId) ?? roleId);

		const claimedByMe = claim.claimed_by_user_id !== null && claim.claimed_by_user_id === userId;
		const claimedByOther = claim.claimed_by_user_id !== null && claim.claimed_by_user_id !== userId;

		return {
			enabled: true,
			discord_provider_available: discordProviderAvailable,
			discord_connected: true,
			discord_user_id: discordUserId,
			claim: {
				discord_user_id: claim.discord_user_id,
				username: claim.username,
				display_name: claim.display_name,
				nick: claim.nick,
				role_ids: roleIds,
				role_names: roleNames,
				message_count: claim.message_count,
				has_avatar: Boolean(claim.avatar_data || claim.avatar_url),
				already_claimed_by_me: claimedByMe,
				claimed_by_other: claimedByOther,
			},
		};
	}

	async executeClaim(params: {
		user: User;
		authSession: AuthSession;
		guildId: GuildID;
		options: DiscordClaimExecuteRequest;
		request: Request;
		requestCache: RequestCache;
	}): Promise<DiscordClaimExecuteResponse> {
		const {user, authSession, guildId, options, request, requestCache} = params;
		const userId = user.id;
		const {guildData} = await this.deps.guildService.getGuildAuthenticated({userId, guildId});

		const discordUserId = await this.resolveVerifiedDiscordUserId(userId);
		if (!discordUserId) {
			throw InputValidationError.create(
				'discord_connection',
				'Link your Discord account in User Settings → Connections before claiming your Discord profile.',
			);
		}

		const claim = await this.repository.getClaim(guildId, discordUserId);
		if (!claim) {
			throw new NotFoundError({
				code: APIErrorCodes.NOT_FOUND,
				message: 'No imported Discord profile was found for your linked Discord account on this server.',
			});
		}
		if (claim.claimed_by_user_id !== null && claim.claimed_by_user_id !== userId) {
			throw new ConflictError({
				code: APIErrorCodes.CONFLICT,
				message: 'This imported Discord profile has already been claimed by another user.',
			});
		}

		await this.repository.markClaimed(guildId, discordUserId, userId);

		let reattributedMessages = 0;
		let skippedMessages = 0;
		if (options.claim_messages && claim.message_count > 0) {
			const pairs = await this.repository.getMessagePairs(guildId, discordUserId);
			const channelOwnershipCache = new Map<string, boolean>();
			const isGuildChannel = async (channelIdRaw: string): Promise<boolean> => {
				const cached = channelOwnershipCache.get(channelIdRaw);
				if (cached !== undefined) return cached;
				const channel = await this.deps.channelRepository.channelData.findUnique(createChannelID(BigInt(channelIdRaw)));
				const belongs = channel?.guildId === guildId;
				channelOwnershipCache.set(channelIdRaw, belongs);
				return belongs;
			};

			for (let offset = 0; offset < pairs.length; offset += REATTRIBUTE_CONCURRENCY) {
				const slice = pairs.slice(offset, offset + REATTRIBUTE_CONCURRENCY);
				const outcomes = await Promise.all(
					slice.map(async (pair) => {
						if (!(await isGuildChannel(pair.channelId))) return 'skipped' as const;
						return this.deps.channelRepository.messages.reattributeImportedMessage(
							createChannelID(BigInt(pair.channelId)),
							createMessageID(BigInt(pair.messageId)),
							userId,
						);
					}),
				);
				for (const outcome of outcomes) {
					if (outcome === 'reattributed') reattributedMessages += 1;
					else if (outcome === 'skipped' || outcome === 'missing') skippedMessages += 1;
				}
			}
		}

		const ownerId = createUserID(BigInt(guildData.owner_id));
		const claimAuditReason = `Discord account claim (${claim.username} / ${claim.discord_user_id})`;
		const restoredRoles: Array<string> = [];
		const rolesImportedByUserId = claim.roles_imported_by_user_id;
		if (options.restore_roles && rolesImportedByUserId === null && parseClaimRoleIds(claim.role_ids_json).length > 0) {
			Logger.warn(
				{guildId: guildId.toString(), userId: userId.toString(), discordUserId: claim.discord_user_id},
				'Skipping Discord claim role restore: entry has no recorded importer, re-run the claim import',
			);
		}
		if (options.restore_roles && rolesImportedByUserId !== null) {
			const guildRoles = await this.deps.guildService.roles.listRoles({userId, guildId});
			const validRoleIds = new Set(guildRoles.filter((role) => role.id !== guildId.toString()).map((role) => role.id));
			const roleIds = parseClaimRoleIds(claim.role_ids_json).filter((roleId) => validRoleIds.has(roleId));
			for (const roleId of roleIds) {
				try {
					// Act as the member who imported the roles: the regular role assignment path re-checks that they
					// still hold MANAGE_ROLES and outrank the role (or own the guild) at claim time.
					await this.deps.guildService.members.addMemberRole(
						{
							userId: rolesImportedByUserId,
							targetId: userId,
							guildId,
							roleId: createRoleID(BigInt(roleId)),
							requestCache,
						},
						claimAuditReason,
					);
					restoredRoles.push(roleId);
				} catch (error) {
					Logger.warn(
						{error, guildId: guildId.toString(), userId: userId.toString(), roleId},
						'Failed to restore claimed Discord role',
					);
				}
			}
		}

		let restoredNick = false;
		if (options.restore_nick && claim.nick) {
			try {
				await this.deps.guildService.members.updateMember(
					{
						userId: ownerId,
						targetId: userId,
						guildId,
						data: {nick: claim.nick},
						requestCache,
					},
					claimAuditReason,
				);
				restoredNick = true;
			} catch (error) {
				Logger.warn(
					{error, guildId: guildId.toString(), userId: userId.toString()},
					'Failed to restore claimed Discord nickname',
				);
			}
		}

		let restoredDisplayName = false;
		let restoredAvatar = false;
		const profilePatch: {global_name?: string; avatar?: string} = {};
		if (options.restore_display_name && claim.display_name) {
			const parsedDisplayName = GlobalNameType.safeParse(claim.display_name.slice(0, 32));
			if (parsedDisplayName.success) {
				profilePatch.global_name = parsedDisplayName.data;
			}
		}
		if (options.restore_avatar) {
			const avatarData =
				claim.avatar_data ?? (claim.avatar_url ? await fetchDiscordAvatarAsDataUri(claim.avatar_url) : null);
			if (avatarData) {
				profilePatch.avatar = avatarData;
			}
		}
		if (profilePatch.global_name !== undefined || profilePatch.avatar !== undefined) {
			try {
				await this.deps.userService.accountService.update({
					user,
					oldAuthSession: authSession,
					data: profilePatch,
					request,
				});
				restoredDisplayName = profilePatch.global_name !== undefined;
				restoredAvatar = profilePatch.avatar !== undefined;
			} catch (error) {
				Logger.warn({error, userId: userId.toString()}, 'Failed to restore claimed Discord profile fields');
			}
		}

		return {
			reattributed_messages: reattributedMessages,
			skipped_messages: skippedMessages,
			restored_roles: restoredRoles,
			restored_nick: restoredNick,
			restored_display_name: restoredDisplayName,
			restored_avatar: restoredAvatar,
		};
	}
}
