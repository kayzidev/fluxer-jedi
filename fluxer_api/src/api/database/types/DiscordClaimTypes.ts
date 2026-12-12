// SPDX-License-Identifier: AGPL-3.0-or-later

import type {GuildID, UserID} from '@app/api/BrandedTypes';

export interface DiscordClaimGuildRow {
	guild_id: GuildID;
	enabled: boolean;
	entry_count: number;
	message_count: number;
	updated_at: Date;
}

export const DISCORD_CLAIM_GUILD_COLUMNS = [
	'guild_id',
	'enabled',
	'entry_count',
	'message_count',
	'updated_at',
] as const satisfies ReadonlyArray<keyof DiscordClaimGuildRow>;

export interface DiscordClaimRow {
	guild_id: GuildID;
	discord_user_id: string;
	username: string;
	display_name: string | null;
	nick: string | null;
	role_ids_json: string;
	joined_at: string | null;
	avatar_url: string | null;
	avatar_data: string | null;
	roles_imported_by_user_id: UserID | null;
	message_chunks: number;
	message_count: number;
	claimed_by_user_id: UserID | null;
	claimed_at: Date | null;
	updated_at: Date;
}

export const DISCORD_CLAIM_COLUMNS = [
	'guild_id',
	'discord_user_id',
	'username',
	'display_name',
	'nick',
	'role_ids_json',
	'joined_at',
	'avatar_url',
	'avatar_data',
	'roles_imported_by_user_id',
	'message_chunks',
	'message_count',
	'claimed_by_user_id',
	'claimed_at',
	'updated_at',
] as const satisfies ReadonlyArray<keyof DiscordClaimRow>;

export interface DiscordClaimMessageChunkRow {
	guild_id: GuildID;
	discord_user_id: string;
	chunk_index: number;
	pairs_json: string;
}

export const DISCORD_CLAIM_MESSAGE_CHUNK_COLUMNS = [
	'guild_id',
	'discord_user_id',
	'chunk_index',
	'pairs_json',
] as const satisfies ReadonlyArray<keyof DiscordClaimMessageChunkRow>;
