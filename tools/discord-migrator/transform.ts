// SPDX-License-Identifier: AGPL-3.0-or-later

import {extname} from 'node:path';
import type {ExportedEmbed, ExportedUser} from './types.ts';

// Fluxer permission bitmask union (standard + thread-aware bits aligned with Discord bit positions)
const FLUXER_SUPPORTED_PERMISSION_BITS =
	(1n << 0n) | // CREATE_INSTANT_INVITE
	(1n << 1n) | // KICK_MEMBERS
	(1n << 2n) | // BAN_MEMBERS
	(1n << 3n) | // ADMINISTRATOR
	(1n << 4n) | // MANAGE_CHANNELS
	(1n << 5n) | // MANAGE_GUILD
	(1n << 6n) | // ADD_REACTIONS
	(1n << 7n) | // VIEW_AUDIT_LOG
	(1n << 8n) | // PRIORITY_SPEAKER
	(1n << 9n) | // STREAM
	(1n << 10n) | // VIEW_CHANNEL
	(1n << 11n) | // SEND_MESSAGES
	(1n << 12n) | // SEND_TTS_MESSAGES
	(1n << 13n) | // MANAGE_MESSAGES
	(1n << 14n) | // EMBED_LINKS
	(1n << 15n) | // ATTACH_FILES
	(1n << 16n) | // READ_MESSAGE_HISTORY
	(1n << 17n) | // MENTION_EVERYONE
	(1n << 18n) | // USE_EXTERNAL_EMOJIS
	(1n << 20n) | // CONNECT
	(1n << 21n) | // SPEAK
	(1n << 22n) | // MUTE_MEMBERS
	(1n << 23n) | // DEAFEN_MEMBERS
	(1n << 24n) | // MOVE_MEMBERS
	(1n << 25n) | // USE_VAD
	(1n << 26n) | // CHANGE_NICKNAME
	(1n << 27n) | // MANAGE_NICKNAMES
	(1n << 28n) | // MANAGE_ROLES
	(1n << 29n) | // MANAGE_WEBHOOKS
	(1n << 30n) | // MANAGE_EXPRESSIONS
	(1n << 34n) | // MANAGE_THREADS
	(1n << 35n) | // CREATE_PUBLIC_THREADS
	(1n << 36n) | // CREATE_PRIVATE_THREADS
	(1n << 37n) | // USE_EXTERNAL_STICKERS
	(1n << 38n) | // SEND_MESSAGES_IN_THREADS
	(1n << 40n) | // MODERATE_MEMBERS
	(1n << 46n) | // SEND_VOICE_MESSAGES
	(1n << 49n) | // SEND_POLLS
	(1n << 51n); // PIN_MESSAGES

export const DISCORD_CHANNEL_TYPES = {
	GUILD_TEXT: 0,
	GUILD_VOICE: 2,
	GUILD_CATEGORY: 4,
	GUILD_ANNOUNCEMENT: 5,
	ANNOUNCEMENT_THREAD: 10,
	PUBLIC_THREAD: 11,
	PRIVATE_THREAD: 12,
	GUILD_STAGE_VOICE: 13,
	GUILD_FORUM: 15,
	GUILD_MEDIA: 16,
} as const;

export function maskPermissionsForFluxer(rawPermissions: string | number | bigint | null | undefined): string {
	if (rawPermissions === undefined || rawPermissions === null || rawPermissions === '') {
		return '0';
	}
	try {
		const bits = BigInt(rawPermissions);
		return (bits & FLUXER_SUPPORTED_PERMISSION_BITS).toString();
	} catch {
		return '0';
	}
}

export function mapDiscordChannelTypeToFluxer(discordType: number): number | null {
	switch (discordType) {
		case DISCORD_CHANNEL_TYPES.GUILD_TEXT:
		case DISCORD_CHANNEL_TYPES.GUILD_VOICE:
		case DISCORD_CHANNEL_TYPES.GUILD_CATEGORY:
		case DISCORD_CHANNEL_TYPES.GUILD_ANNOUNCEMENT:
		case DISCORD_CHANNEL_TYPES.GUILD_FORUM:
		case DISCORD_CHANNEL_TYPES.GUILD_MEDIA:
			return discordType;
		case DISCORD_CHANNEL_TYPES.GUILD_STAGE_VOICE:
			return DISCORD_CHANNEL_TYPES.GUILD_VOICE;
		default:
			return null;
	}
}

export function isThreadParentChannelType(discordType: number): boolean {
	return (
		discordType === DISCORD_CHANNEL_TYPES.GUILD_TEXT ||
		discordType === DISCORD_CHANNEL_TYPES.GUILD_ANNOUNCEMENT ||
		discordType === DISCORD_CHANNEL_TYPES.GUILD_FORUM ||
		discordType === DISCORD_CHANNEL_TYPES.GUILD_MEDIA
	);
}

export function isForumOrMediaChannelType(discordType: number): boolean {
	return discordType === DISCORD_CHANNEL_TYPES.GUILD_FORUM || discordType === DISCORD_CHANNEL_TYPES.GUILD_MEDIA;
}

export function isMessageHistoryChannelType(discordType: number): boolean {
	return (
		discordType === DISCORD_CHANNEL_TYPES.GUILD_TEXT ||
		discordType === DISCORD_CHANNEL_TYPES.GUILD_ANNOUNCEMENT ||
		discordType === DISCORD_CHANNEL_TYPES.GUILD_VOICE ||
		discordType === DISCORD_CHANNEL_TYPES.GUILD_STAGE_VOICE
	);
}

export interface ContentRewriteMaps {
	channelMap: Record<string, string>;
	roleMap: Record<string, string>;
	emojiMap: Record<string, string>;
	users: Record<string, ExportedUser>;
}

export function rewriteMessageContent(content: string, maps: ContentRewriteMaps): string {
	if (!content) return content;

	let result = content;

	// Rewrite custom emojis <:name:id> or <a:name:id>
	result = result.replace(/<(a?):([a-zA-Z0-9_]+):(\d+)>/g, (_full, animated: string, name: string, oldId: string) => {
		const mapped = maps.emojiMap[oldId];
		if (!mapped) return `:${name}:`;
		return `<${animated}:${name}:${mapped}>`;
	});

	// Rewrite channel mentions <#id>
	result = result.replace(/<#(\d+)>/g, (full, oldId: string) => {
		const mapped = maps.channelMap[oldId];
		return mapped ? `<#${mapped}>` : full;
	});

	// Rewrite role mentions <@&id>
	result = result.replace(/<@&(\d+)>/g, (full, oldId: string) => {
		const mapped = maps.roleMap[oldId];
		return mapped ? `<@&${mapped}>` : full;
	});

	// Rewrite user mentions <@id> or <@!id> into readable @DisplayName
	result = result.replace(/<@!?(\d+)>/g, (full, oldId: string) => {
		const user = maps.users[oldId];
		if (!user) return full;
		return `@${user.displayName || user.username}`;
	});

	return result;
}

function clipText(value: string | null | undefined, maxLen: number): string | undefined {
	if (!value) return undefined;
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function isValidHttpUrl(value: string | null | undefined): value is string {
	if (!value) return false;
	try {
		const parsed = new URL(value);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

export interface FluxerRichEmbed {
	title?: string;
	description?: string;
	url?: string;
	timestamp?: string;
	color?: number;
	footer?: {text: string; icon_url?: string};
	image?: {url: string};
	thumbnail?: {url: string};
	author?: {name: string; url?: string; icon_url?: string};
	fields?: Array<{name: string; value: string; inline?: boolean}>;
}

export function sanitizeEmbedsForFluxer(embeds: Array<ExportedEmbed>): Array<FluxerRichEmbed> {
	const output: Array<FluxerRichEmbed> = [];
	for (const embed of embeds.slice(0, 10)) {
		// Skip auto-generated video/gifv/link unfurl embeds without text if they only duplicate URLs
		if (embed.type && embed.type !== 'rich' && !embed.title && !embed.description && !embed.fields?.length) {
			continue;
		}
		const clean: FluxerRichEmbed = {};
		const title = clipText(embed.title, 256);
		if (title) clean.title = title;
		const description = clipText(embed.description, 4096);
		if (description) clean.description = description;
		if (isValidHttpUrl(embed.url)) clean.url = embed.url;
		if (embed.timestamp && Number.isFinite(Date.parse(embed.timestamp))) {
			clean.timestamp = new Date(embed.timestamp).toISOString();
		}
		if (
			typeof embed.color === 'number' &&
			Number.isInteger(embed.color) &&
			embed.color >= 0 &&
			embed.color <= 0xffffff
		) {
			clean.color = embed.color;
		}
		if (embed.footer?.text) {
			const footerText = clipText(embed.footer.text, 2048);
			if (footerText) {
				clean.footer = {
					text: footerText,
					...(isValidHttpUrl(embed.footer.icon_url) ? {icon_url: embed.footer.icon_url} : {}),
				};
			}
		}
		if (isValidHttpUrl(embed.image?.url)) {
			clean.image = {url: embed.image.url};
		}
		if (isValidHttpUrl(embed.thumbnail?.url)) {
			clean.thumbnail = {url: embed.thumbnail.url};
		}
		if (embed.author?.name) {
			const authorName = clipText(embed.author.name, 256);
			if (authorName) {
				clean.author = {
					name: authorName,
					...(isValidHttpUrl(embed.author.url) ? {url: embed.author.url} : {}),
					...(isValidHttpUrl(embed.author.icon_url) ? {icon_url: embed.author.icon_url} : {}),
				};
			}
		}
		if (embed.fields && embed.fields.length > 0) {
			const cleanFields: Array<{name: string; value: string; inline?: boolean}> = [];
			for (const field of embed.fields.slice(0, 25)) {
				const name = clipText(field.name, 256);
				const value = clipText(field.value, 1024);
				if (name && value) {
					cleanFields.push({name, value, ...(field.inline !== undefined ? {inline: field.inline} : {})});
				}
			}
			if (cleanFields.length > 0) clean.fields = cleanFields;
		}
		if (Object.keys(clean).length > 0) {
			output.push(clean);
		}
	}
	return output;
}

export function sanitizeEmojiName(name: string, fallbackIndex: number): string {
	const cleaned = name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 32);
	if (cleaned.length >= 2) return cleaned;
	return `emoji_${fallbackIndex}`;
}

export function sanitizeStickerName(name: string, fallbackIndex: number): string {
	const trimmed = name.trim().slice(0, 30);
	if (trimmed.length >= 2) return trimmed;
	return `sticker_${fallbackIndex}`;
}

export function sanitizeFilename(name: string): string {
	const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
	return safe || 'file.bin';
}

export function guessMimeType(filePath: string): string {
	switch (extname(filePath).toLowerCase()) {
		case '.png':
			return 'image/png';
		case '.gif':
			return 'image/gif';
		case '.webp':
			return 'image/webp';
		case '.jpg':
		case '.jpeg':
			return 'image/jpeg';
		case '.mp4':
			return 'video/mp4';
		case '.webm':
			return 'video/webm';
		case '.mp3':
			return 'audio/mpeg';
		case '.ogg':
			return 'audio/ogg';
		case '.pdf':
			return 'application/pdf';
		case '.txt':
			return 'text/plain';
		case '.json':
			return 'application/json';
		default:
			return 'application/octet-stream';
	}
}

export function bufferToDataUrl(buffer: Buffer, filePath: string): string {
	const mime = guessMimeType(filePath);
	return `data:${mime};base64,${buffer.toString('base64')}`;
}
