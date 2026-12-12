// SPDX-License-Identifier: AGPL-3.0-or-later

import type {GuildID, UserID} from '@app/api/BrandedTypes';
import {fetchMany, fetchOne, upsertOne} from '@app/api/database/CassandraQueryExecution';
import {Db} from '@app/api/database/CassandraTypes';
import type {
	DiscordClaimGuildRow,
	DiscordClaimMessageChunkRow,
	DiscordClaimRow,
} from '@app/api/database/types/DiscordClaimTypes';
import {DiscordClaimGuilds, DiscordClaimMessageChunks, DiscordClaims} from '@app/api/Tables';

const MESSAGE_CHUNK_SIZE = 2000;

const FETCH_GUILD_META_CQL = DiscordClaimGuilds.selectCql({
	where: DiscordClaimGuilds.where.eq('guild_id'),
	limit: 1,
});

const FETCH_CLAIM_CQL = DiscordClaims.selectCql({
	where: [DiscordClaims.where.eq('guild_id'), DiscordClaims.where.eq('discord_user_id')],
	limit: 1,
});

const FETCH_GUILD_CLAIMS_CQL = DiscordClaims.selectCql({
	where: DiscordClaims.where.eq('guild_id'),
});

const FETCH_MESSAGE_CHUNKS_CQL = DiscordClaimMessageChunks.selectCql({
	where: [DiscordClaimMessageChunks.where.eq('guild_id'), DiscordClaimMessageChunks.where.eq('discord_user_id')],
});

export interface DiscordClaimMessagePair {
	channelId: string;
	messageId: string;
}

export interface UpsertDiscordClaimInput {
	guildId: GuildID;
	discordUserId: string;
	username: string;
	displayName: string | null;
	nick: string | null;
	roleIds: Array<string>;
	/** Member who imported `roleIds`; their permissions gate role restoration at claim time. */
	rolesImportedByUserId: UserID;
	joinedAt: string | null;
	avatarUrl: string | null;
	avatarData: string | null;
	messages: Array<DiscordClaimMessagePair>;
	replaceMessages: boolean;
}

function parsePairs(raw: string): Array<DiscordClaimMessagePair> {
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		const out: Array<DiscordClaimMessagePair> = [];
		for (const item of parsed) {
			if (Array.isArray(item) && typeof item[0] === 'string' && typeof item[1] === 'string') {
				out.push({channelId: item[0], messageId: item[1]});
			}
		}
		return out;
	} catch {
		return [];
	}
}

export function parseClaimRoleIds(raw: string): Array<string> {
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((value): value is string => typeof value === 'string' && value.length > 0);
	} catch {
		return [];
	}
}

export class DiscordClaimRepository {
	async getGuildMeta(guildId: GuildID): Promise<DiscordClaimGuildRow | null> {
		return fetchOne<DiscordClaimGuildRow>(FETCH_GUILD_META_CQL, {guild_id: guildId});
	}

	async getClaim(guildId: GuildID, discordUserId: string): Promise<DiscordClaimRow | null> {
		return fetchOne<DiscordClaimRow>(FETCH_CLAIM_CQL, {
			guild_id: guildId,
			discord_user_id: discordUserId,
		});
	}

	async getMessagePairs(guildId: GuildID, discordUserId: string): Promise<Array<DiscordClaimMessagePair>> {
		const chunks = await fetchMany<DiscordClaimMessageChunkRow>(FETCH_MESSAGE_CHUNKS_CQL, {
			guild_id: guildId,
			discord_user_id: discordUserId,
		});
		chunks.sort((a, b) => a.chunk_index - b.chunk_index);
		const pairs: Array<DiscordClaimMessagePair> = [];
		for (const chunk of chunks) {
			pairs.push(...parsePairs(chunk.pairs_json));
		}
		return pairs;
	}

	async upsertClaim(input: UpsertDiscordClaimInput): Promise<{totalMessages: number}> {
		const existing = await this.getClaim(input.guildId, input.discordUserId);
		const merged = new Map<string, DiscordClaimMessagePair>();
		if (existing && !input.replaceMessages && existing.message_chunks > 0) {
			const previous = await this.getMessagePairs(input.guildId, input.discordUserId);
			for (const pair of previous) {
				merged.set(`${pair.channelId}:${pair.messageId}`, pair);
			}
		}
		for (const pair of input.messages) {
			merged.set(`${pair.channelId}:${pair.messageId}`, pair);
		}
		const allPairs = [...merged.values()];
		const chunkCount = Math.ceil(allPairs.length / MESSAGE_CHUNK_SIZE);
		for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
			const slice = allPairs.slice(chunkIndex * MESSAGE_CHUNK_SIZE, (chunkIndex + 1) * MESSAGE_CHUNK_SIZE);
			const compact = slice.map((pair) => [pair.channelId, pair.messageId]);
			await upsertOne(
				DiscordClaimMessageChunks.upsertAll({
					guild_id: input.guildId,
					discord_user_id: input.discordUserId,
					chunk_index: chunkIndex,
					pairs_json: JSON.stringify(compact),
				}),
			);
		}
		const prevChunkCount = existing?.message_chunks ?? 0;
		for (let staleIndex = chunkCount; staleIndex < prevChunkCount; staleIndex++) {
			await upsertOne(
				DiscordClaimMessageChunks.deleteByPk({
					guild_id: input.guildId,
					discord_user_id: input.discordUserId,
					chunk_index: staleIndex,
				}),
			);
		}
		const replacesRoles = input.roleIds.length > 0;
		const roleIds = replacesRoles ? input.roleIds : parseClaimRoleIds(existing?.role_ids_json ?? '[]');
		const rolesImportedByUserId = replacesRoles
			? input.rolesImportedByUserId
			: (existing?.roles_imported_by_user_id ?? null);
		const now = new Date();
		await upsertOne(
			DiscordClaims.upsertAll({
				guild_id: input.guildId,
				discord_user_id: input.discordUserId,
				username: input.username,
				display_name: input.displayName ?? existing?.display_name ?? null,
				nick: input.nick ?? existing?.nick ?? null,
				role_ids_json: JSON.stringify(roleIds),
				joined_at: input.joinedAt ?? existing?.joined_at ?? null,
				avatar_url: input.avatarUrl ?? existing?.avatar_url ?? null,
				avatar_data: input.avatarData ?? existing?.avatar_data ?? null,
				roles_imported_by_user_id: rolesImportedByUserId,
				message_chunks: chunkCount,
				message_count: allPairs.length,
				claimed_by_user_id: existing?.claimed_by_user_id ?? null,
				claimed_at: existing?.claimed_at ?? null,
				updated_at: now,
			}),
		);
		return {totalMessages: allPairs.length};
	}

	async refreshGuildMeta(guildId: GuildID): Promise<DiscordClaimGuildRow> {
		const rows = await fetchMany<DiscordClaimRow>(FETCH_GUILD_CLAIMS_CQL, {guild_id: guildId});
		let messageCount = 0;
		for (const row of rows) {
			messageCount += row.message_count;
		}
		const meta: DiscordClaimGuildRow = {
			guild_id: guildId,
			enabled: rows.length > 0,
			entry_count: rows.length,
			message_count: messageCount,
			updated_at: new Date(),
		};
		await upsertOne(DiscordClaimGuilds.upsertAll(meta));
		return meta;
	}

	async markClaimed(guildId: GuildID, discordUserId: string, userId: UserID): Promise<void> {
		await upsertOne(
			DiscordClaims.patchByPk(
				{guild_id: guildId, discord_user_id: discordUserId},
				{
					claimed_by_user_id: Db.set(userId),
					claimed_at: Db.set(new Date()),
					updated_at: Db.set(new Date()),
				},
			),
		);
	}
}
