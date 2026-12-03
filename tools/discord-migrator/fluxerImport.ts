// SPDX-License-Identifier: AGPL-3.0-or-later

import {existsSync} from 'node:fs';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError, requestJson} from './http.ts';
import {
	bufferToDataUrl,
	DISCORD_CHANNEL_TYPES,
	guessMimeType,
	isForumOrMediaChannelType,
	mapDiscordChannelTypeToFluxer,
	maskPermissionsForFluxer,
	rewriteMessageContent,
	sanitizeEmbedsForFluxer,
	sanitizeEmojiName,
	sanitizeStickerName,
} from './transform.ts';
import type {
	ExportedChannel,
	ExportedEmoji,
	ExportedGuild,
	ExportedMessage,
	ExportedRole,
	ExportedSticker,
	ExportedThread,
	ExportedUser,
	ImportState,
} from './types.ts';

export interface FluxerImportOptions {
	fluxerUrl: string;
	token: string;
	archiveDir: string;
	targetGuildId?: string | null;
	guildNameOverride?: string | null;
	skipAssets?: boolean;
	skipMessages?: boolean;
	skipThreads?: boolean;
	keepWebhooks?: boolean;
	includeManagedRoles?: boolean;
	onlyChannels?: Set<string> | null;
	dryRun?: boolean;
}

interface FluxerGuildResponse {
	id: string;
	name: string;
	system_channel_id?: string | null;
}

interface FluxerRoleResponse {
	id: string;
	name: string;
}

interface FluxerChannelResponse {
	id: string;
	name: string;
	type: number;
	available_tags?: Array<{id: string; name: string}>;
}

interface FluxerWebhookResponse {
	id: string;
	token?: string;
}

interface FluxerMessageResponse {
	id: string;
	channel_id: string;
}

interface FluxerThreadResponse {
	id: string;
}

const DEFAULT_STATE = (fluxerUrl: string): ImportState => ({
	version: 1,
	fluxerUrl,
	guildId: null,
	guildConfigured: false,
	roleMap: {},
	rolesPositioned: false,
	emojiMap: {},
	stickerMap: {},
	channelMap: {},
	forumTagMap: {},
	channelsPositioned: false,
	guildRefsUpdated: false,
	webhookMap: {},
	threadMap: {},
	messageMap: {},
	completedChannels: [],
	completedThreads: [],
});

async function readJson<T>(path: string): Promise<T> {
	const raw = await readFile(path, 'utf8');
	return JSON.parse(raw) as T;
}

async function readDataUrlIfExists(archiveDir: string, relPath: string | null): Promise<string | null> {
	if (!relPath) return null;
	const full = join(archiveDir, relPath);
	if (!existsSync(full)) return null;
	const buffer = await readFile(full);
	return bufferToDataUrl(buffer, full);
}

async function readJsonlMessages(filePath: string): Promise<Array<ExportedMessage>> {
	if (!existsSync(filePath)) return [];
	const raw = await readFile(filePath, 'utf8');
	const messages: Array<ExportedMessage> = [];
	for (const line of raw.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		messages.push(JSON.parse(trimmed) as ExportedMessage);
	}
	return messages;
}

function normalizeApiBase(fluxerUrl: string): string {
	const clean = fluxerUrl.replace(/\/+$/, '');
	if (clean.endsWith('/api/v1')) return clean;
	if (clean.endsWith('/api')) return `${clean}/v1`;
	return `${clean}/api/v1`;
}

function authHeaders(token: string, json = true): Record<string, string> {
	return {
		Authorization: token,
		...(json ? {'Content-Type': 'application/json'} : {}),
		'User-Agent': 'FluxerJediDiscordMigrator/1.0',
	};
}

function buildOverwritePayload(
	channel: ExportedChannel,
	roleMap: Record<string, string>,
): Array<{id: string; type: number; allow: string; deny: string}> {
	const overwrites: Array<{id: string; type: number; allow: string; deny: string}> = [];
	for (const ow of channel.permission_overwrites) {
		// Only role overwrites (type === 0) can be mapped cleanly onto Fluxer roles
		if (ow.type !== 0) continue;
		const mappedRoleId = roleMap[ow.id];
		if (!mappedRoleId) continue;
		overwrites.push({
			id: mappedRoleId,
			type: 0,
			allow: maskPermissionsForFluxer(ow.allow),
			deny: maskPermissionsForFluxer(ow.deny),
		});
	}
	return overwrites;
}

function buildChannelCreateBody(
	channel: ExportedChannel,
	fluxerType: number,
	parentId: string | null,
	overwrites: Array<{id: string; type: number; allow: string; deny: string}>,
): Record<string, unknown> {
	const name = (channel.name || 'canal').slice(0, 100);
	const body: Record<string, unknown> = {
		type: fluxerType,
		name,
		nsfw: channel.nsfw,
		...(parentId ? {parent_id: parentId} : {}),
		...(overwrites.length > 0 ? {permission_overwrites: overwrites} : {}),
	};
	if (channel.topic && fluxerType !== DISCORD_CHANNEL_TYPES.GUILD_CATEGORY) {
		body.topic = channel.topic.slice(0, 1024);
	}
	if (channel.rate_limit_per_user > 0 && fluxerType !== DISCORD_CHANNEL_TYPES.GUILD_CATEGORY) {
		body.rate_limit_per_user = Math.min(channel.rate_limit_per_user, 21600);
	}
	if (fluxerType === DISCORD_CHANNEL_TYPES.GUILD_VOICE) {
		if (channel.bitrate && channel.bitrate >= 8000) {
			body.bitrate = Math.min(channel.bitrate, 96000);
		}
		if (channel.user_limit && channel.user_limit > 0) {
			body.user_limit = Math.min(channel.user_limit, 99);
		}
	}
	if (isForumOrMediaChannelType(fluxerType) && channel.available_tags.length > 0) {
		body.available_tags = channel.available_tags.slice(0, 20).map((tag) => ({
			name: tag.name.slice(0, 20),
			moderated: tag.moderated,
			...(tag.emoji_name ? {emoji_name: tag.emoji_name} : {}),
		}));
	}
	return body;
}

function clampAfkTimeout(seconds: number): number {
	return Math.max(60, Math.min(3600, seconds || 300));
}

export async function runFluxerImport(options: FluxerImportOptions): Promise<ImportState> {
	const apiBase = normalizeApiBase(options.fluxerUrl);
	const archiveDir = options.archiveDir;
	const statePath = join(archiveDir, 'import-state.json');

	const guild = await readJson<ExportedGuild>(join(archiveDir, 'guild.json'));
	const roles = await readJson<Array<ExportedRole>>(join(archiveDir, 'roles.json'));
	const channels = await readJson<Array<ExportedChannel>>(join(archiveDir, 'channels.json'));
	const threads = existsSync(join(archiveDir, 'threads.json'))
		? await readJson<Array<ExportedThread>>(join(archiveDir, 'threads.json'))
		: [];
	const emojis = existsSync(join(archiveDir, 'emojis.json'))
		? await readJson<Array<ExportedEmoji>>(join(archiveDir, 'emojis.json'))
		: [];
	const stickers = existsSync(join(archiveDir, 'stickers.json'))
		? await readJson<Array<ExportedSticker>>(join(archiveDir, 'stickers.json'))
		: [];
	const users = existsSync(join(archiveDir, 'users.json'))
		? await readJson<Record<string, ExportedUser>>(join(archiveDir, 'users.json'))
		: {};

	const state: ImportState = existsSync(statePath) ? await readJson<ImportState>(statePath) : DEFAULT_STATE(apiBase);
	const saveState = async (): Promise<void> => {
		if (options.dryRun) return;
		await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
	};

	if (options.targetGuildId) {
		state.guildId = options.targetGuildId;
	}

	if (options.dryRun) {
		console.log(`[dry-run] Serveur "${guild.name}" :`);
		console.log(`  - ${roles.length} rôles`);
		console.log(`  - ${channels.length} salons/catégories`);
		console.log(`  - ${threads.length} threads`);
		console.log(`  - ${emojis.length} emojis, ${stickers.length} stickers`);
		return state;
	}

	// 1. Create or reuse target guild
	if (!state.guildId) {
		const iconData = options.skipAssets ? null : await readDataUrlIfExists(archiveDir, guild.iconFile);
		const created = await requestJson<FluxerGuildResponse>(`${apiBase}/guilds`, {
			method: 'POST',
			headers: authHeaders(options.token),
			body: JSON.stringify({
				name: (options.guildNameOverride || guild.name || 'Imported Server').slice(0, 100),
				...(iconData ? {icon: iconData} : {}),
				empty_features: false,
			}),
		});
		state.guildId = created.id;
		console.log(`[import] Serveur Fluxer créé : "${created.name}" (${created.id})`);
		// Delete default starter channels created by Fluxer so the Discord layout stays exact
		const existingChannels = await requestJson<Array<FluxerChannelResponse>>(
			`${apiBase}/guilds/${state.guildId}/channels`,
			{headers: authHeaders(options.token)},
		);
		for (const starter of existingChannels) {
			try {
				await requestJson(`${apiBase}/channels/${starter.id}`, {
					method: 'DELETE',
					headers: authHeaders(options.token),
				});
			} catch {
				// Ignore if already removed
			}
		}
		await saveState();
	} else {
		console.log(`[import] Reprise sur le serveur Fluxer ${state.guildId}`);
	}

	const guildId = state.guildId;

	// 2. Apply guild visual assets (banner/splash) & base settings
	if (!state.guildConfigured) {
		const bannerData = options.skipAssets ? null : await readDataUrlIfExists(archiveDir, guild.bannerFile);
		const splashData = options.skipAssets ? null : await readDataUrlIfExists(archiveDir, guild.splashFile);
		const patchBody: Record<string, unknown> = {
			name: (options.guildNameOverride || guild.name).slice(0, 100),
			verification_level: Math.min(guild.verification_level, 4),
			default_message_notifications: Math.min(guild.default_message_notifications, 1),
			explicit_content_filter: Math.min(guild.explicit_content_filter, 2),
			afk_timeout: clampAfkTimeout(guild.afk_timeout),
			system_channel_flags: guild.system_channel_flags,
			...(bannerData ? {banner: bannerData} : {}),
			...(splashData ? {splash: splashData} : {}),
		};
		try {
			await requestJson(`${apiBase}/guilds/${guildId}`, {
				method: 'PATCH',
				headers: authHeaders(options.token),
				body: JSON.stringify(patchBody),
			});
		} catch (error) {
			console.warn('[import] Mise à jour partielle des paramètres serveur ignorée:', (error as Error).message);
		}
		state.guildConfigured = true;
		await saveState();
	}

	// 3. Roles (@everyone + custom roles + exact positions)
	const everyoneRole = roles.find((r) => r.id === guild.id || r.name === '@everyone');
	if (everyoneRole && !state.roleMap[everyoneRole.id]) {
		state.roleMap[everyoneRole.id] = guildId;
		await requestJson(`${apiBase}/guilds/${guildId}/roles/${guildId}`, {
			method: 'PATCH',
			headers: authHeaders(options.token),
			body: JSON.stringify({
				permissions: maskPermissionsForFluxer(everyoneRole.permissions),
			}),
		});
		await saveState();
	}

	const customRoles = roles
		.filter((r) => r.id !== guild.id && r.name !== '@everyone')
		.filter((r) => options.includeManagedRoles || !r.managed)
		.sort((a, b) => a.position - b.position);

	for (const role of customRoles) {
		if (state.roleMap[role.id]) continue;
		const roleIconData = options.skipAssets ? null : await readDataUrlIfExists(archiveDir, role.iconFile);
		const createBody: Record<string, unknown> = {
			name: (role.name || 'role').slice(0, 100),
			color: role.color ?? 0,
			permissions: maskPermissionsForFluxer(role.permissions),
			...(roleIconData ? {icon: roleIconData} : {}),
			...(!roleIconData && role.unicode_emoji ? {unicode_emoji: role.unicode_emoji} : {}),
		};
		const created = await requestJson<FluxerRoleResponse>(`${apiBase}/guilds/${guildId}/roles`, {
			method: 'POST',
			headers: authHeaders(options.token),
			body: JSON.stringify(createBody),
		});
		if (role.hoist || role.mentionable) {
			await requestJson(`${apiBase}/guilds/${guildId}/roles/${created.id}`, {
				method: 'PATCH',
				headers: authHeaders(options.token),
				body: JSON.stringify({
					hoist: role.hoist,
					mentionable: role.mentionable,
				}),
			});
		}
		state.roleMap[role.id] = created.id;
		await saveState();
	}
	console.log(`[import] ${Object.keys(state.roleMap).length} rôles prêts.`);

	if (!state.rolesPositioned && customRoles.length > 1) {
		const positionsPayload = customRoles
			.map((role, index) => ({
				id: state.roleMap[role.id],
				position: index + 1,
			}))
			.filter((item): item is {id: string; position: number} => Boolean(item.id));
		try {
			await requestJson(`${apiBase}/guilds/${guildId}/roles`, {
				method: 'PATCH',
				headers: authHeaders(options.token),
				body: JSON.stringify(positionsPayload),
			});
		} catch (error) {
			console.warn('[import] Ordre des rôles non appliqué:', (error as Error).message);
		}
		state.rolesPositioned = true;
		await saveState();
	}

	// 4. Emojis & Stickers
	if (!options.skipAssets) {
		const pendingEmojis = emojis.filter((e) => !state.emojiMap[e.id] && e.file);
		for (let i = 0; i < pendingEmojis.length; i++) {
			const emoji = pendingEmojis[i];
			const dataUrl = await readDataUrlIfExists(archiveDir, emoji.file);
			if (!dataUrl) continue;
			try {
				const created = await requestJson<{id: string}>(`${apiBase}/guilds/${guildId}/emojis`, {
					method: 'POST',
					headers: authHeaders(options.token),
					body: JSON.stringify({
						name: sanitizeEmojiName(emoji.name, i + 1),
						image: dataUrl,
					}),
				});
				state.emojiMap[emoji.id] = created.id;
				await saveState();
			} catch (error) {
				console.warn(`[import] Emoji "${emoji.name}" ignoré:`, (error as Error).message);
			}
		}
		console.log(`[import] ${Object.keys(state.emojiMap).length} emojis importés.`);

		const pendingStickers = stickers.filter((s) => !state.stickerMap[s.id] && s.file && s.format_type !== 3);
		for (let i = 0; i < pendingStickers.length; i++) {
			const sticker = pendingStickers[i];
			const dataUrl = await readDataUrlIfExists(archiveDir, sticker.file);
			if (!dataUrl) continue;
			const tags = sticker.tags
				.split(',')
				.map((t) => t.trim().slice(0, 30))
				.filter(Boolean)
				.slice(0, 10);
			try {
				const created = await requestJson<{id: string}>(`${apiBase}/guilds/${guildId}/stickers`, {
					method: 'POST',
					headers: authHeaders(options.token),
					body: JSON.stringify({
						name: sanitizeStickerName(sticker.name, i + 1),
						...(sticker.description ? {description: sticker.description.slice(0, 500)} : {}),
						tags,
						image: dataUrl,
					}),
				});
				state.stickerMap[sticker.id] = created.id;
				await saveState();
			} catch (error) {
				console.warn(`[import] Sticker "${sticker.name}" ignoré:`, (error as Error).message);
			}
		}
		console.log(`[import] ${Object.keys(state.stickerMap).length} stickers importés.`);
	}

	// 5. Categories first, then child channels
	const categories = channels
		.filter((c) => c.type === DISCORD_CHANNEL_TYPES.GUILD_CATEGORY)
		.sort((a, b) => a.position - b.position);
	const nonCategories = channels
		.filter((c) => c.type !== DISCORD_CHANNEL_TYPES.GUILD_CATEGORY)
		.sort((a, b) => a.position - b.position);

	for (const category of categories) {
		if (state.channelMap[category.id]) continue;
		const overwrites = buildOverwritePayload(category, state.roleMap);
		const created = await requestJson<FluxerChannelResponse>(`${apiBase}/guilds/${guildId}/channels`, {
			method: 'POST',
			headers: authHeaders(options.token),
			body: JSON.stringify(buildChannelCreateBody(category, DISCORD_CHANNEL_TYPES.GUILD_CATEGORY, null, overwrites)),
		});
		state.channelMap[category.id] = created.id;
		await saveState();
	}

	for (const channel of nonCategories) {
		if (state.channelMap[channel.id]) continue;
		const fluxerType = mapDiscordChannelTypeToFluxer(channel.type);
		if (fluxerType === null) {
			console.warn(`[import] Type de salon non supporté (${channel.type}) pour #${channel.name}, ignoré.`);
			continue;
		}
		const parentId = channel.parent_id ? (state.channelMap[channel.parent_id] ?? null) : null;
		const overwrites = buildOverwritePayload(channel, state.roleMap);
		const created = await requestJson<FluxerChannelResponse>(`${apiBase}/guilds/${guildId}/channels`, {
			method: 'POST',
			headers: authHeaders(options.token),
			body: JSON.stringify(buildChannelCreateBody(channel, fluxerType, parentId, overwrites)),
		});
		state.channelMap[channel.id] = created.id;
		if (created.available_tags && channel.available_tags.length > 0) {
			const tagMapping: Record<string, string> = {};
			for (const srcTag of channel.available_tags) {
				const matched = created.available_tags.find(
					(t) => t.name.toLowerCase() === srcTag.name.slice(0, 20).toLowerCase(),
				);
				if (matched) tagMapping[srcTag.id] = matched.id;
			}
			state.forumTagMap[channel.id] = tagMapping;
		}
		await saveState();
	}
	console.log(`[import] ${Object.keys(state.channelMap).length} salons/catégories créés.`);

	if (!state.channelsPositioned) {
		const positionUpdates = [...categories, ...nonCategories]
			.map((ch) => ({
				id: state.channelMap[ch.id],
				position: ch.position,
				...(ch.parent_id && state.channelMap[ch.parent_id] ? {parent_id: state.channelMap[ch.parent_id]} : {}),
			}))
			.filter((item): item is {id: string; position: number; parent_id?: string} => Boolean(item.id));
		if (positionUpdates.length > 0) {
			try {
				await requestJson(`${apiBase}/guilds/${guildId}/channels`, {
					method: 'PATCH',
					headers: authHeaders(options.token),
					body: JSON.stringify(positionUpdates),
				});
			} catch (error) {
				console.warn('[import] Ordre des salons non appliqué:', (error as Error).message);
			}
		}
		state.channelsPositioned = true;
		await saveState();
	}

	if (!state.guildRefsUpdated) {
		const refsPatch: Record<string, unknown> = {};
		if (guild.system_channel_id && state.channelMap[guild.system_channel_id]) {
			refsPatch.system_channel_id = state.channelMap[guild.system_channel_id];
		}
		if (guild.afk_channel_id && state.channelMap[guild.afk_channel_id]) {
			refsPatch.afk_channel_id = state.channelMap[guild.afk_channel_id];
		}
		if (Object.keys(refsPatch).length > 0) {
			try {
				await requestJson(`${apiBase}/guilds/${guildId}`, {
					method: 'PATCH',
					headers: authHeaders(options.token),
					body: JSON.stringify(refsPatch),
				});
			} catch (error) {
				console.warn('[import] Références system/afk non appliquées:', (error as Error).message);
			}
		}
		state.guildRefsUpdated = true;
		await saveState();
	}

	if (options.skipMessages) {
		console.log('[import] Terminé (historique des messages ignoré via --skip-messages).');
		return state;
	}

	// 6. Replay messages & threads via authenticated historical import endpoint
	const avatarCache = new Map<string, string | null>();
	const getAvatarData = async (authorId: string): Promise<string | null> => {
		if (avatarCache.has(authorId)) return avatarCache.get(authorId) ?? null;
		const user = users[authorId];
		const dataUrl = user?.avatarFile ? await readDataUrlIfExists(archiveDir, user.avatarFile) : null;
		avatarCache.set(authorId, dataUrl);
		return dataUrl;
	};

	const ensureImportWebhook = async (fluxerChannelId: string): Promise<string> => {
		if (state.webhookMap[fluxerChannelId]) {
			return state.webhookMap[fluxerChannelId];
		}
		const created = await requestJson<FluxerWebhookResponse>(`${apiBase}/channels/${fluxerChannelId}/webhooks`, {
			method: 'POST',
			headers: authHeaders(options.token),
			body: JSON.stringify({name: 'Discord Import'}),
		});
		state.webhookMap[fluxerChannelId] = created.id;
		await saveState();
		return created.id;
	};

	const importSingleMessage = async (
		webhookId: string,
		msg: ExportedMessage,
		extra?: {threadId?: string; threadName?: string; appliedTags?: Array<string>},
	): Promise<FluxerMessageResponse | null> => {
		const rewrittenContent = rewriteMessageContent(msg.content, {
			channelMap: state.channelMap,
			roleMap: state.roleMap,
			emojiMap: state.emojiMap,
			users,
		});
		const cleanEmbeds = sanitizeEmbedsForFluxer(msg.embeds);
		const mappedStickers = msg.sticker_ids
			.map((sid) => state.stickerMap[sid])
			.filter((sid): sid is string => Boolean(sid));

		// Gather existing local attachment files (up to 10 per message)
		const localAttachments: Array<{
			index: number;
			filename: string;
			description: string | null;
			spoiler: boolean;
			buffer: Buffer;
			mime: string;
		}> = [];
		for (const att of msg.attachments.slice(0, 10)) {
			if (!att.localFile) continue;
			const full = join(archiveDir, att.localFile);
			if (!existsSync(full)) continue;
			const buffer = await readFile(full);
			const filename = att.spoiler && !att.filename.startsWith('SPOILER_') ? `SPOILER_${att.filename}` : att.filename;
			localAttachments.push({
				index: localAttachments.length,
				filename,
				description: att.description,
				spoiler: att.spoiler,
				buffer,
				mime: att.content_type || guessMimeType(full),
			});
		}

		// Build content fallback if message only had system text or un-downloaded attachments
		let finalContent = rewrittenContent;
		if (!finalContent && cleanEmbeds.length === 0 && localAttachments.length === 0 && mappedStickers.length === 0) {
			const missingUrls = msg.attachments.map((a) => a.url).filter(Boolean);
			if (missingUrls.length > 0) {
				finalContent = missingUrls.join('\n');
			} else {
				return null;
			}
		}

		const avatarData = await getAvatarData(msg.author_id);
		const replyTargetId =
			msg.referenced_message_id && (!msg.referenced_channel_id || msg.referenced_channel_id === msg.channel_id)
				? state.messageMap[msg.referenced_message_id]
				: undefined;

		const avatarField: Record<string, string> = {};
		if (avatarData) {
			avatarField.avatar_data = avatarData;
		} else if (msg.author_avatar_url) {
			avatarField.avatar_url = msg.author_avatar_url;
		}

		const payload: Record<string, unknown> = {
			username: (msg.author_name || 'Discord User').slice(0, 80),
			...avatarField,
			...(finalContent ? {content: finalContent.slice(0, 2000)} : {}),
			...(cleanEmbeds.length > 0 ? {embeds: cleanEmbeds} : {}),
			...(mappedStickers.length > 0 ? {sticker_ids: mappedStickers} : {}),
			...(replyTargetId ? {message_reference: {message_id: replyTargetId}} : {}),
			timestamp: msg.timestamp,
			source_id: msg.id,
			...(msg.edited_timestamp ? {edited_timestamp: msg.edited_timestamp} : {}),
			...(msg.pinned ? {pinned: true} : {}),
			silent: true,
			...(extra?.threadName ? {thread_name: extra.threadName.slice(0, 100)} : {}),
			...(extra?.appliedTags && extra.appliedTags.length > 0 ? {applied_tags: extra.appliedTags} : {}),
		};

		const query = extra?.threadId ? `?thread_id=${encodeURIComponent(extra.threadId)}` : '';
		const endpoint = `${apiBase}/webhooks/${webhookId}/import${query}`;

		if (localAttachments.length > 0) {
			payload.attachments = localAttachments.map((att) => ({
				id: att.index,
				filename: att.filename,
				...(att.description ? {description: att.description.slice(0, 1024)} : {}),
			}));
			const form = new FormData();
			form.append('payload_json', JSON.stringify(payload));
			for (const att of localAttachments) {
				form.append(`files[${att.index}]`, new Blob([new Uint8Array(att.buffer)], {type: att.mime}), att.filename);
			}
			return requestJson<FluxerMessageResponse>(endpoint, {
				method: 'POST',
				headers: authHeaders(options.token, false),
				body: form,
			});
		}

		return requestJson<FluxerMessageResponse>(endpoint, {
			method: 'POST',
			headers: authHeaders(options.token, true),
			body: JSON.stringify(payload),
		});
	};

	const completedChannelsSet = new Set(state.completedChannels);
	for (const channel of nonCategories) {
		if (options.onlyChannels && !options.onlyChannels.has(channel.id)) continue;
		if (completedChannelsSet.has(channel.id)) continue;
		const fluxerChannelId = state.channelMap[channel.id];
		if (!fluxerChannelId) continue;
		const fluxerType = mapDiscordChannelTypeToFluxer(channel.type);
		if (fluxerType === null || isForumOrMediaChannelType(fluxerType)) continue;

		const messages = await readJsonlMessages(join(archiveDir, 'messages', `${channel.id}.jsonl`));
		if (messages.length === 0) {
			completedChannelsSet.add(channel.id);
			state.completedChannels = Array.from(completedChannelsSet);
			await saveState();
			continue;
		}

		let webhookId: string;
		try {
			webhookId = await ensureImportWebhook(fluxerChannelId);
		} catch (error) {
			console.warn(`[import] Impossible de créer un webhook sur #${channel.name}:`, (error as Error).message);
			continue;
		}

		console.log(`[import] Import de ${messages.length} messages dans #${channel.name}...`);
		let importedCount = 0;
		for (const msg of messages) {
			if (state.messageMap[msg.id]) continue;
			try {
				const created = await importSingleMessage(webhookId, msg);
				if (created) {
					state.messageMap[msg.id] = created.id;
					importedCount += 1;
					if (importedCount % 25 === 0) {
						await saveState();
						console.log(`[import]   #${channel.name} : ${importedCount}/${messages.length}`);
					}
				}
			} catch (error) {
				const detail =
					error instanceof HttpError ? `${error.status} ${error.body.slice(0, 160)}` : (error as Error).message;
				console.warn(`[import]   Message ${msg.id} ignoré dans #${channel.name} : ${detail}`);
			}
		}
		completedChannelsSet.add(channel.id);
		state.completedChannels = Array.from(completedChannelsSet);
		await saveState();
		console.log(`[import] #${channel.name} terminé (${importedCount} nouveaux messages).`);
	}

	// 7. Import threads (forum posts + text threads)
	if (!options.skipThreads && threads.length > 0) {
		const completedThreadsSet = new Set(state.completedThreads);
		for (const thread of threads) {
			if (options.onlyChannels && !options.onlyChannels.has(thread.parent_id) && !options.onlyChannels.has(thread.id)) {
				continue;
			}
			if (completedThreadsSet.has(thread.id)) continue;
			const parentChannel = channels.find((c) => c.id === thread.parent_id);
			const fluxerParentId = state.channelMap[thread.parent_id];
			if (!parentChannel || !fluxerParentId) continue;

			const threadMessages = await readJsonlMessages(join(archiveDir, 'messages', `${thread.id}.jsonl`));
			const isForum = isForumOrMediaChannelType(parentChannel.type);

			let webhookId: string;
			try {
				webhookId = await ensureImportWebhook(fluxerParentId);
			} catch (error) {
				console.warn(
					`[import] Impossible de créer un webhook pour le thread "${thread.name}":`,
					(error as Error).message,
				);
				continue;
			}

			let fluxerThreadId: string | undefined = state.threadMap[thread.id];
			let startIndex = 0;

			if (!fluxerThreadId) {
				if (isForum) {
					const starterMsg = threadMessages[0] ?? {
						id: thread.id,
						channel_id: thread.id,
						type: 0,
						author_id: thread.owner_id ?? '0',
						author_name: users[thread.owner_id ?? '']?.displayName ?? 'Discord Import',
						author_avatar_url: users[thread.owner_id ?? '']?.avatarUrl ?? null,
						author_bot: false,
						content: thread.name,
						timestamp: thread.create_timestamp ?? new Date().toISOString(),
						edited_timestamp: null,
						pinned: false,
						flags: 0,
						embeds: [],
						attachments: [],
						sticker_ids: [],
						referenced_message_id: null,
						referenced_channel_id: null,
						reactions: [],
					};
					const tagMap = state.forumTagMap[thread.parent_id] ?? {};
					const appliedTags = thread.applied_tags
						.map((tagId) => tagMap[tagId])
						.filter((tagId): tagId is string => Boolean(tagId));
					try {
						const created = await importSingleMessage(webhookId, starterMsg, {
							threadName: thread.name,
							appliedTags,
						});
						if (created) {
							fluxerThreadId = created.channel_id;
							state.threadMap[thread.id] = fluxerThreadId;
							state.messageMap[starterMsg.id] = created.id;
							startIndex = threadMessages.length > 0 ? 1 : 0;
							await saveState();
						}
					} catch (error) {
						console.warn(`[import] Post forum "${thread.name}" ignoré:`, (error as Error).message);
						continue;
					}
				} else {
					try {
						const starterFluxerMsgId = state.messageMap[thread.id];
						if (starterFluxerMsgId) {
							const created = await requestJson<FluxerThreadResponse>(
								`${apiBase}/channels/${fluxerParentId}/messages/${starterFluxerMsgId}/threads`,
								{
									method: 'POST',
									headers: authHeaders(options.token),
									body: JSON.stringify({
										name: thread.name.slice(0, 100),
										...(thread.auto_archive_duration ? {auto_archive_duration: thread.auto_archive_duration} : {}),
									}),
								},
							);
							fluxerThreadId = created.id;
						} else {
							const created = await requestJson<FluxerThreadResponse>(`${apiBase}/channels/${fluxerParentId}/threads`, {
								method: 'POST',
								headers: authHeaders(options.token),
								body: JSON.stringify({
									name: thread.name.slice(0, 100),
									type: thread.type === DISCORD_CHANNEL_TYPES.PRIVATE_THREAD ? 12 : 11,
									...(thread.auto_archive_duration ? {auto_archive_duration: thread.auto_archive_duration} : {}),
								}),
							});
							fluxerThreadId = created.id;
						}
						state.threadMap[thread.id] = fluxerThreadId;
						await saveState();
					} catch (error) {
						console.warn(`[import] Thread "${thread.name}" ignoré:`, (error as Error).message);
						continue;
					}
				}
			}

			if (!fluxerThreadId) continue;

			let importedThreadMsgs = 0;
			for (let i = startIndex; i < threadMessages.length; i++) {
				const msg = threadMessages[i];
				if (state.messageMap[msg.id]) continue;
				try {
					const created = await importSingleMessage(webhookId, msg, {threadId: fluxerThreadId});
					if (created) {
						state.messageMap[msg.id] = created.id;
						importedThreadMsgs += 1;
						if (importedThreadMsgs % 25 === 0) await saveState();
					}
				} catch (error) {
					console.warn(`[import]   Message thread ${msg.id} ignoré:`, (error as Error).message);
				}
			}
			completedThreadsSet.add(thread.id);
			state.completedThreads = Array.from(completedThreadsSet);
			await saveState();
			console.log(`[import] Thread "${thread.name}" terminé (${importedThreadMsgs} nouveaux messages).`);
		}
	}

	// 8. Clean up temporary import webhooks
	if (!options.keepWebhooks) {
		for (const [channelId, webhookId] of Object.entries(state.webhookMap)) {
			try {
				await requestJson(`${apiBase}/webhooks/${webhookId}`, {
					method: 'DELETE',
					headers: authHeaders(options.token),
				});
				delete state.webhookMap[channelId];
			} catch {
				// Best-effort cleanup
			}
		}
		await saveState();
	}

	console.log(`[import] Migration terminée sur le serveur Fluxer ${guildId} !`);
	return state;
}
