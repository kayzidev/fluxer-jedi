// SPDX-License-Identifier: AGPL-3.0-or-later

import {SnowflakeStringType} from '@fluxer/schema/src/primitives/SchemaPrimitives';
import {z} from 'zod';

const DiscordUserIdType = z
	.string()
	.regex(/^\d{15,25}$/, 'Discord user ID must be a 15-25 digit numeric snowflake')
	.describe('Discord numeric user snowflake ID');

const DiscordClaimMessageRefSchema = z.object({
	channel_id: SnowflakeStringType.describe('Fluxer channel or thread ID where the message was imported'),
	message_id: SnowflakeStringType.describe('Fluxer message ID created during import'),
});

const DiscordClaimImportEntrySchema = z.object({
	discord_user_id: DiscordUserIdType,
	username: z.string().min(1).max(64).describe('Original Discord username'),
	display_name: z.string().max(64).nullish().describe('Original Discord global display name'),
	nick: z.string().max(32).nullish().describe('Original Discord guild nickname'),
	role_ids: z.array(SnowflakeStringType).max(250).default([]).describe('Mapped Fluxer guild role IDs'),
	joined_at: z.iso.datetime().nullish().describe('Original ISO8601 guild join timestamp on Discord'),
	avatar_url: z.string().max(512).nullish().describe('Original Discord avatar HTTPS URL'),
	avatar_data: z
		.string()
		.max(2 * 1024 * 1024)
		.nullish()
		.describe('Optional base64 data URI of the user Discord avatar'),
	messages: z
		.array(DiscordClaimMessageRefSchema)
		.max(50_000)
		.default([])
		.describe('Fluxer channel/message ID pairs originally authored by this Discord user'),
});

export const DiscordClaimImportRequest = z.object({
	entries: z.array(DiscordClaimImportEntrySchema).min(1).max(500).describe('Discord member claim entries to upsert'),
	replace_messages: z
		.boolean()
		.optional()
		.describe('When true, replaces stored message references for these users instead of merging'),
});

export type DiscordClaimImportRequest = z.infer<typeof DiscordClaimImportRequest>;

export const DiscordClaimImportResponse = z.object({
	guild_id: SnowflakeStringType,
	imported_entries: z.number().int().min(0),
	imported_messages: z.number().int().min(0),
});

export type DiscordClaimImportResponse = z.infer<typeof DiscordClaimImportResponse>;

const DiscordClaimPreviewSchema = z.object({
	discord_user_id: DiscordUserIdType,
	username: z.string(),
	display_name: z.string().nullable(),
	nick: z.string().nullable(),
	role_ids: z.array(SnowflakeStringType),
	role_names: z.array(z.string()),
	message_count: z.number().int().min(0),
	has_avatar: z.boolean(),
	already_claimed_by_me: z.boolean(),
	claimed_by_other: z.boolean(),
});

export const DiscordClaimStatusResponse = z.object({
	enabled: z.boolean().describe('Whether this guild has imported Discord claim records'),
	discord_provider_available: z.boolean().describe('Whether the instance has an enabled Discord OAuth provider'),
	discord_connected: z.boolean().describe('Whether the current user has linked a verified Discord OAuth account'),
	discord_user_id: DiscordUserIdType.nullable(),
	claim: DiscordClaimPreviewSchema.nullable(),
});

export type DiscordClaimStatusResponse = z.infer<typeof DiscordClaimStatusResponse>;

export const DiscordClaimExecuteRequest = z.object({
	claim_messages: z.boolean().default(true).describe('Reattribute imported webhook messages to the current user'),
	restore_roles: z.boolean().default(true).describe('Restore mapped Discord roles on this guild'),
	restore_nick: z.boolean().default(true).describe('Restore Discord server nickname on this guild'),
	restore_display_name: z.boolean().default(false).describe('Restore Discord display name as Fluxer global name'),
	restore_avatar: z.boolean().default(false).describe('Restore Discord avatar as Fluxer profile avatar'),
});

export type DiscordClaimExecuteRequest = z.infer<typeof DiscordClaimExecuteRequest>;

export const DiscordClaimExecuteResponse = z.object({
	reattributed_messages: z.number().int().min(0),
	skipped_messages: z.number().int().min(0),
	restored_roles: z.array(SnowflakeStringType),
	restored_nick: z.boolean(),
	restored_display_name: z.boolean(),
	restored_avatar: z.boolean(),
});

export type DiscordClaimExecuteResponse = z.infer<typeof DiscordClaimExecuteResponse>;
