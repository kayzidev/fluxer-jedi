// SPDX-License-Identifier: AGPL-3.0-or-later

import {createChannelID, createGuildID, createMessageID, createUserID} from '@app/api/BrandedTypes';
import type {DiscordClaimGuildRow, DiscordClaimRow} from '@app/api/database/types/DiscordClaimTypes';
import type {
	DiscordClaimMessagePair,
	DiscordClaimRepository,
	UpsertDiscordClaimInput,
} from '@app/api/guild/repositories/DiscordClaimRepository';
import {DiscordClaimService} from '@app/api/guild/services/DiscordClaimService';
import type {AuthSession} from '@app/api/models/AuthSession';
import type {User} from '@app/api/models/User';
import {ConnectionTypes} from '@fluxer/constants/src/ConnectionConstants';
import {ConflictError} from '@fluxer/errors/src/domains/core/ConflictError';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';
import {describe, expect, it, vi} from 'vitest';

class InMemoryDiscordClaimRepository {
	readonly guilds = new Map<string, DiscordClaimGuildRow>();
	readonly claims = new Map<string, DiscordClaimRow>();
	readonly messages = new Map<string, Array<DiscordClaimMessagePair>>();

	async getGuildMeta(guildId: bigint): Promise<DiscordClaimGuildRow | null> {
		return this.guilds.get(guildId.toString()) ?? null;
	}

	async getClaim(guildId: bigint, discordUserId: string): Promise<DiscordClaimRow | null> {
		return this.claims.get(`${guildId.toString()}:${discordUserId}`) ?? null;
	}

	async getMessagePairs(guildId: bigint, discordUserId: string): Promise<Array<DiscordClaimMessagePair>> {
		return [...(this.messages.get(`${guildId.toString()}:${discordUserId}`) ?? [])];
	}

	async upsertClaim(input: UpsertDiscordClaimInput): Promise<{totalMessages: number}> {
		const key = `${input.guildId.toString()}:${input.discordUserId}`;
		const existing = this.claims.get(key) ?? null;
		const merged = new Map<string, DiscordClaimMessagePair>();
		if (existing && !input.replaceMessages) {
			for (const pair of this.messages.get(key) ?? []) {
				merged.set(`${pair.channelId}:${pair.messageId}`, pair);
			}
		}
		for (const pair of input.messages) {
			merged.set(`${pair.channelId}:${pair.messageId}`, pair);
		}
		const allPairs = [...merged.values()];
		this.messages.set(key, allPairs);
		this.claims.set(key, {
			guild_id: input.guildId,
			discord_user_id: input.discordUserId,
			username: input.username,
			display_name: input.displayName ?? existing?.display_name ?? null,
			nick: input.nick ?? existing?.nick ?? null,
			role_ids_json: JSON.stringify(input.roleIds),
			joined_at: input.joinedAt ?? existing?.joined_at ?? null,
			avatar_url: input.avatarUrl ?? existing?.avatar_url ?? null,
			avatar_data: input.avatarData ?? existing?.avatar_data ?? null,
			message_chunks: allPairs.length > 0 ? 1 : 0,
			message_count: allPairs.length,
			claimed_by_user_id: existing?.claimed_by_user_id ?? null,
			claimed_at: existing?.claimed_at ?? null,
			updated_at: new Date(),
		});
		return {totalMessages: allPairs.length};
	}

	async refreshGuildMeta(guildId: bigint): Promise<DiscordClaimGuildRow> {
		const prefix = `${guildId.toString()}:`;
		let entryCount = 0;
		let messageCount = 0;
		for (const [key, row] of this.claims.entries()) {
			if (!key.startsWith(prefix)) continue;
			entryCount += 1;
			messageCount += row.message_count;
		}
		const meta: DiscordClaimGuildRow = {
			guild_id: createGuildID(guildId),
			enabled: entryCount > 0,
			entry_count: entryCount,
			message_count: messageCount,
			updated_at: new Date(),
		};
		this.guilds.set(guildId.toString(), meta);
		return meta;
	}

	async markClaimed(guildId: bigint, discordUserId: string, userId: bigint): Promise<void> {
		const key = `${guildId.toString()}:${discordUserId}`;
		const existing = this.claims.get(key);
		if (!existing) return;
		this.claims.set(key, {
			...existing,
			claimed_by_user_id: createUserID(userId),
			claimed_at: new Date(),
		});
	}
}

function createHarness() {
	const guildId = createGuildID(1000n);
	const ownerId = createUserID(2000n);
	const memberId = createUserID(3000n);
	const otherUserId = createUserID(4000n);
	const channelInGuild = createChannelID(5000n);
	const channelOutsideGuild = createChannelID(5001n);
	const repo = new InMemoryDiscordClaimRepository();

	const systemAddMemberRole = vi.fn().mockResolvedValue(undefined);
	const updateMember = vi.fn().mockResolvedValue({});
	const updateUser = vi.fn().mockResolvedValue({});
	const reattributeImportedMessage = vi.fn().mockResolvedValue('reattributed');

	const connectionsByUser = new Map<string, Array<{connection_type: string; identifier: string}>>();

	const service = new DiscordClaimService({
		repository: repo as unknown as DiscordClaimRepository,
		guildService: {
			getGuildAuthenticated: vi.fn().mockResolvedValue({
				guildData: {owner_id: ownerId.toString()},
				checkPermission: vi.fn().mockResolvedValue(undefined),
			}),
			roles: {
				listRoles: vi.fn().mockResolvedValue([
					{id: guildId.toString(), name: '@everyone'},
					{id: '101', name: 'Moderators'},
					{id: '102', name: 'VIP'},
				]),
			},
			members: {
				systemAddMemberRole,
				updateMember,
			},
		} as never,
		channelRepository: {
			channelData: {
				findUnique: vi.fn().mockImplementation(async (channelId: bigint) => {
					if (channelId === channelInGuild) return {guildId};
					if (channelId === channelOutsideGuild) return {guildId: createGuildID(9999n)};
					return null;
				}),
			},
			messages: {
				reattributeImportedMessage,
			},
		} as never,
		connectionService: {
			getConnectionsForUser: vi.fn().mockImplementation(async (uid: bigint) => {
				return connectionsByUser.get(uid.toString()) ?? [];
			}),
		} as never,
		instanceConfigRepository: {
			getConnectionProviderIndex: vi
				.fn()
				.mockResolvedValue(new Map([['discord', {provider: {id: 'discord', enabled: true}}]])),
		} as never,
		userService: {
			accountService: {
				update: updateUser,
			},
		} as never,
	});

	return {
		guildId,
		ownerId,
		memberId,
		otherUserId,
		channelInGuild,
		channelOutsideGuild,
		repo,
		service,
		connectionsByUser,
		systemAddMemberRole,
		updateMember,
		updateUser,
		reattributeImportedMessage,
	};
}

describe('DiscordClaimService', () => {
	it('imports claims, filters invalid roles, and previews status before/after Discord link', async () => {
		const h = createHarness();
		const imported = await h.service.importClaims({
			userId: h.ownerId,
			guildId: h.guildId,
			data: {
				entries: [
					{
						discord_user_id: '123456789012345678',
						username: 'jedi_pote',
						display_name: 'Jedi Pote',
						nick: 'Pote du Serveur',
						role_ids: [h.guildId.toString(), '101', '999999'],
						avatar_data: 'data:image/png;base64,iVBORw0KGgo=',
						messages: [
							{channel_id: h.channelInGuild.toString(), message_id: '7001'},
							{channel_id: h.channelOutsideGuild.toString(), message_id: '7002'},
						],
					},
				],
			},
		});

		expect(imported).toEqual({
			guild_id: h.guildId.toString(),
			imported_entries: 1,
			imported_messages: 2,
		});

		// Before linking Discord -> enabled=true, discord_connected=false, claim=null.
		const beforeLink = await h.service.getClaimStatus({userId: h.memberId, guildId: h.guildId});
		expect(beforeLink).toEqual({
			enabled: true,
			discord_provider_available: true,
			discord_connected: false,
			discord_user_id: null,
			claim: null,
		});

		// Link verified Discord OAuth connection -> preview matches claim and filters out @everyone / unknown roles.
		h.connectionsByUser.set(h.memberId.toString(), [
			{connection_type: ConnectionTypes.OAUTH, identifier: 'discord:deadbeef:123456789012345678'},
		]);
		const afterLink = await h.service.getClaimStatus({userId: h.memberId, guildId: h.guildId});
		expect(afterLink.discord_connected).toBe(true);
		expect(afterLink.claim).toEqual({
			discord_user_id: '123456789012345678',
			username: 'jedi_pote',
			display_name: 'Jedi Pote',
			nick: 'Pote du Serveur',
			role_ids: ['101'],
			role_names: ['Moderators'],
			message_count: 2,
			has_avatar: true,
			already_claimed_by_me: false,
			claimed_by_other: false,
		});
	});

	it('reattributes guild messages, skips foreign channels, restores roles/nick/profile, and blocks second user', async () => {
		const h = createHarness();
		await h.service.importClaims({
			userId: h.ownerId,
			guildId: h.guildId,
			data: {
				entries: [
					{
						discord_user_id: '123456789012345678',
						username: 'jedi_pote',
						display_name: 'Jedi Pote',
						nick: 'Pote du Serveur',
						role_ids: ['101', '102'],
						avatar_data: 'data:image/png;base64,iVBORw0KGgo=',
						messages: [
							{channel_id: h.channelInGuild.toString(), message_id: '7001'},
							{channel_id: h.channelOutsideGuild.toString(), message_id: '7002'},
						],
					},
				],
			},
		});

		// Rejects when Discord is not connected.
		await expect(
			h.service.executeClaim({
				user: {id: h.memberId} as User,
				authSession: {} as AuthSession,
				guildId: h.guildId,
				options: {
					claim_messages: true,
					restore_roles: true,
					restore_nick: true,
					restore_display_name: true,
					restore_avatar: true,
				},
				request: new Request('https://fluxer.kayzi.fr/api/v1/guilds/1000/discord-claim'),
				requestCache: {} as never,
			}),
		).rejects.toThrow(InputValidationError);

		// Link Discord and execute claim.
		h.connectionsByUser.set(h.memberId.toString(), [
			{connection_type: ConnectionTypes.OAUTH, identifier: 'discord:deadbeef:123456789012345678'},
		]);
		const result = await h.service.executeClaim({
			user: {id: h.memberId} as User,
			authSession: {} as AuthSession,
			guildId: h.guildId,
			options: {
				claim_messages: true,
				restore_roles: true,
				restore_nick: true,
				restore_display_name: true,
				restore_avatar: true,
			},
			request: new Request('https://fluxer.kayzi.fr/api/v1/guilds/1000/discord-claim'),
			requestCache: {} as never,
		});

		expect(result).toEqual({
			reattributed_messages: 1,
			skipped_messages: 1,
			restored_roles: ['101', '102'],
			restored_nick: true,
			restored_display_name: true,
			restored_avatar: true,
		});
		expect(h.reattributeImportedMessage).toHaveBeenCalledTimes(1);
		expect(h.reattributeImportedMessage).toHaveBeenCalledWith(h.channelInGuild, createMessageID(7001n), h.memberId);
		expect(h.systemAddMemberRole).toHaveBeenCalledTimes(2);
		expect(h.updateMember).toHaveBeenCalledTimes(1);
		expect(h.updateUser).toHaveBeenCalledTimes(1);

		// Another user linking the same Discord ID cannot steal the claim.
		h.connectionsByUser.set(h.otherUserId.toString(), [
			{connection_type: ConnectionTypes.OAUTH, identifier: 'discord:deadbeef:123456789012345678'},
		]);
		await expect(
			h.service.executeClaim({
				user: {id: h.otherUserId} as User,
				authSession: {} as AuthSession,
				guildId: h.guildId,
				options: {
					claim_messages: true,
					restore_roles: true,
					restore_nick: true,
					restore_display_name: false,
					restore_avatar: false,
				},
				request: new Request('https://fluxer.kayzi.fr/api/v1/guilds/1000/discord-claim'),
				requestCache: {} as never,
			}),
		).rejects.toThrow(ConflictError);
	});
});
