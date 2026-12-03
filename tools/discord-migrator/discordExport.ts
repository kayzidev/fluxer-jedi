// SPDX-License-Identifier: AGPL-3.0-or-later

import {existsSync} from 'node:fs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {downloadToFile, HttpError, requestJson} from './http.ts';
import {isMessageHistoryChannelType, isThreadParentChannelType, sanitizeFilename} from './transform.ts';
import type {
	ExportedAttachment,
	ExportedChannel,
	ExportedEmbed,
	ExportedEmoji,
	ExportedGuild,
	ExportedGuildMember,
	ExportedMessage,
	ExportedRole,
	ExportedSticker,
	ExportedThread,
	ExportedUser,
	ExportManifest,
} from './types.ts';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_CDN_BASE = 'https://cdn.discordapp.com';

export interface DiscordExportOptions {
	botToken: string;
	guildId: string;
	outDir: string;
	skipMessages?: boolean;
	skipMedia?: boolean;
	skipThreads?: boolean;
	maxFileMb?: number;
	maxMessagesPerChannel?: number | null;
	onlyChannels?: Set<string> | null;
	resume?: boolean;
}

interface DiscordApiGuild {
	id: string;
	name: string;
	description?: string | null;
	icon?: string | null;
	banner?: string | null;
	splash?: string | null;
	verification_level?: number;
	default_message_notifications?: number;
	explicit_content_filter?: number;
	afk_channel_id?: string | null;
	afk_timeout?: number;
	system_channel_id?: string | null;
	system_channel_flags?: number;
	rules_channel_id?: string | null;
	nsfw_level?: number;
	roles?: Array<DiscordApiRole>;
	emojis?: Array<DiscordApiEmoji>;
	stickers?: Array<DiscordApiSticker>;
}

interface DiscordApiRole {
	id: string;
	name: string;
	color?: number;
	hoist?: boolean;
	position?: number;
	permissions?: string;
	managed?: boolean;
	mentionable?: boolean;
	unicode_emoji?: string | null;
	icon?: string | null;
}

interface DiscordApiChannel {
	id: string;
	type: number;
	name?: string;
	position?: number;
	parent_id?: string | null;
	topic?: string | null;
	nsfw?: boolean;
	rate_limit_per_user?: number;
	bitrate?: number | null;
	user_limit?: number | null;
	default_auto_archive_duration?: number | null;
	default_thread_rate_limit_per_user?: number | null;
	permission_overwrites?: Array<{id: string; type: number; allow: string; deny: string}>;
	available_tags?: Array<{
		id: string;
		name: string;
		moderated?: boolean;
		emoji_id?: string | null;
		emoji_name?: string | null;
	}>;
	owner_id?: string | null;
	applied_tags?: Array<string>;
	thread_metadata?: {
		archived?: boolean;
		locked?: boolean;
		auto_archive_duration?: number;
		create_timestamp?: string | null;
	};
}

interface DiscordApiEmoji {
	id: string;
	name?: string | null;
	animated?: boolean;
}

interface DiscordApiSticker {
	id: string;
	name: string;
	description?: string | null;
	tags?: string;
	format_type?: number;
}

interface DiscordApiUser {
	id: string;
	username: string;
	global_name?: string | null;
	avatar?: string | null;
	bot?: boolean;
}

interface DiscordApiMessage {
	id: string;
	channel_id: string;
	type?: number;
	author: DiscordApiUser;
	content?: string;
	timestamp: string;
	edited_timestamp?: string | null;
	pinned?: boolean;
	flags?: number;
	embeds?: Array<ExportedEmbed>;
	attachments?: Array<{
		id: string;
		filename: string;
		content_type?: string | null;
		size?: number;
		url: string;
		description?: string | null;
	}>;
	sticker_items?: Array<{id: string}>;
	message_reference?: {message_id?: string; channel_id?: string};
	mentions?: Array<DiscordApiUser>;
	reactions?: Array<{emoji: {name?: string | null; id?: string | null}; count: number}>;
}

function discordHeaders(botToken: string): Record<string, string> {
	return {
		Authorization: `Bot ${botToken}`,
		'User-Agent': 'FluxerJediDiscordMigrator/1.0',
	};
}

function discordAvatarUrl(user: DiscordApiUser): string | null {
	if (!user.avatar) return null;
	const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
	return `${DISCORD_CDN_BASE}/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
}

function discordGuildAssetUrl(
	kind: 'icons' | 'banners' | 'splashes',
	guildId: string,
	hash: string,
): {
	url: string;
	ext: string;
} {
	const ext = hash.startsWith('a_') ? 'gif' : 'png';
	return {
		url: `${DISCORD_CDN_BASE}/${kind}/${guildId}/${hash}.${ext}?size=1024`,
		ext,
	};
}

function toExportedThread(raw: DiscordApiChannel): ExportedThread | null {
	if (!raw.parent_id) return null;
	return {
		id: raw.id,
		type: raw.type,
		name: raw.name ?? 'thread',
		parent_id: raw.parent_id,
		owner_id: raw.owner_id ?? null,
		rate_limit_per_user: raw.rate_limit_per_user ?? 0,
		applied_tags: raw.applied_tags ?? [],
		archived: raw.thread_metadata?.archived ?? false,
		locked: raw.thread_metadata?.locked ?? false,
		auto_archive_duration: raw.thread_metadata?.auto_archive_duration ?? null,
		create_timestamp: raw.thread_metadata?.create_timestamp ?? null,
	};
}

async function writeJson(path: string, data: unknown): Promise<void> {
	await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

async function fetchArchivedThreads(
	headers: Record<string, string>,
	channelId: string,
	visibility: 'public' | 'private',
): Promise<Array<DiscordApiChannel>> {
	const threads: Array<DiscordApiChannel> = [];
	let before: string | undefined;
	for (let page = 0; page < 50; page++) {
		const params = new URLSearchParams({limit: '100'});
		if (before) params.set('before', before);
		const url = `${DISCORD_API_BASE}/channels/${channelId}/threads/archived/${visibility}?${params.toString()}`;
		try {
			const res = await requestJson<{threads: Array<DiscordApiChannel>; has_more?: boolean}>(url, {headers});
			if (!res.threads || res.threads.length === 0) break;
			threads.push(...res.threads);
			if (!res.has_more) break;
			const last = res.threads[res.threads.length - 1];
			before = last?.thread_metadata?.create_timestamp ?? last?.id;
			if (!before) break;
		} catch (error) {
			if (error instanceof HttpError && (error.status === 403 || error.status === 404)) {
				break;
			}
			throw error;
		}
	}
	return threads;
}

export async function runDiscordExport(options: DiscordExportOptions): Promise<ExportManifest> {
	const headers = discordHeaders(options.botToken);
	const outDir = options.outDir;
	await mkdir(outDir, {recursive: true});
	await mkdir(join(outDir, 'messages'), {recursive: true});

	console.log(`[export] Récupération du serveur Discord ${options.guildId}...`);
	const rawGuild = await requestJson<DiscordApiGuild>(
		`${DISCORD_API_BASE}/guilds/${options.guildId}?with_counts=true`,
		{
			headers,
		},
	);
	const rawChannels = await requestJson<Array<DiscordApiChannel>>(
		`${DISCORD_API_BASE}/guilds/${options.guildId}/channels`,
		{headers},
	);

	// 1. Guild metadata & visual assets
	let iconFile: string | null = null;
	if (rawGuild.icon) {
		const {url, ext} = discordGuildAssetUrl('icons', rawGuild.id, rawGuild.icon);
		const rel = `assets/guild/icon.${ext}`;
		const dl = await downloadToFile(url, join(outDir, rel));
		if (dl.downloaded) iconFile = rel;
	}
	let bannerFile: string | null = null;
	if (rawGuild.banner) {
		const {url, ext} = discordGuildAssetUrl('banners', rawGuild.id, rawGuild.banner);
		const rel = `assets/guild/banner.${ext}`;
		const dl = await downloadToFile(url, join(outDir, rel));
		if (dl.downloaded) bannerFile = rel;
	}
	let splashFile: string | null = null;
	if (rawGuild.splash) {
		const {url, ext} = discordGuildAssetUrl('splashes', rawGuild.id, rawGuild.splash);
		const rel = `assets/guild/splash.${ext}`;
		const dl = await downloadToFile(url, join(outDir, rel));
		if (dl.downloaded) splashFile = rel;
	}

	const exportedGuild: ExportedGuild = {
		id: rawGuild.id,
		name: rawGuild.name,
		description: rawGuild.description ?? null,
		icon: rawGuild.icon ?? null,
		iconFile,
		banner: rawGuild.banner ?? null,
		bannerFile,
		splash: rawGuild.splash ?? null,
		splashFile,
		verification_level: rawGuild.verification_level ?? 0,
		default_message_notifications: rawGuild.default_message_notifications ?? 0,
		explicit_content_filter: rawGuild.explicit_content_filter ?? 0,
		afk_channel_id: rawGuild.afk_channel_id ?? null,
		afk_timeout: rawGuild.afk_timeout ?? 300,
		system_channel_id: rawGuild.system_channel_id ?? null,
		system_channel_flags: rawGuild.system_channel_flags ?? 0,
		rules_channel_id: rawGuild.rules_channel_id ?? null,
		nsfw_level: rawGuild.nsfw_level ?? 0,
	};
	await writeJson(join(outDir, 'guild.json'), exportedGuild);

	// 2. Roles + custom role icons
	const rawRoles = rawGuild.roles ?? [];
	const exportedRoles: Array<ExportedRole> = [];
	for (const role of rawRoles) {
		let roleIconFile: string | null = null;
		if (role.icon) {
			const rel = `assets/roles/${role.id}.png`;
			const dl = await downloadToFile(
				`${DISCORD_CDN_BASE}/role-icons/${role.id}/${role.icon}.png?size=256`,
				join(outDir, rel),
			);
			if (dl.downloaded) roleIconFile = rel;
		}
		exportedRoles.push({
			id: role.id,
			name: role.name,
			color: role.color ?? 0,
			hoist: role.hoist ?? false,
			position: role.position ?? 0,
			permissions: role.permissions ?? '0',
			managed: role.managed ?? false,
			mentionable: role.mentionable ?? false,
			unicode_emoji: role.unicode_emoji ?? null,
			icon: role.icon ?? null,
			iconFile: roleIconFile,
		});
	}
	exportedRoles.sort((a, b) => a.position - b.position);
	await writeJson(join(outDir, 'roles.json'), exportedRoles);
	console.log(`[export] ${exportedRoles.length} rôles exportés.`);

	// 3. Channels
	const exportedChannels: Array<ExportedChannel> = rawChannels.map((ch) => ({
		id: ch.id,
		type: ch.type,
		name: ch.name ?? '',
		position: ch.position ?? 0,
		parent_id: ch.parent_id ?? null,
		topic: ch.topic ?? null,
		nsfw: ch.nsfw ?? false,
		rate_limit_per_user: ch.rate_limit_per_user ?? 0,
		bitrate: ch.bitrate ?? null,
		user_limit: ch.user_limit ?? null,
		default_auto_archive_duration: ch.default_auto_archive_duration ?? null,
		default_thread_rate_limit_per_user: ch.default_thread_rate_limit_per_user ?? null,
		permission_overwrites: (ch.permission_overwrites ?? []).map((ow) => ({
			id: ow.id,
			type: ow.type,
			allow: ow.allow,
			deny: ow.deny,
		})),
		available_tags: (ch.available_tags ?? []).map((tag) => ({
			id: tag.id,
			name: tag.name,
			moderated: tag.moderated ?? false,
			emoji_id: tag.emoji_id ?? null,
			emoji_name: tag.emoji_name ?? null,
		})),
	}));
	await writeJson(join(outDir, 'channels.json'), exportedChannels);
	console.log(`[export] ${exportedChannels.length} salons/catégories exportés.`);

	// 4. Emojis
	const rawEmojis = rawGuild.emojis ?? [];
	const exportedEmojis: Array<ExportedEmoji> = [];
	for (const emoji of rawEmojis) {
		const animated = emoji.animated ?? false;
		const ext = animated ? 'gif' : 'png';
		const rel = `assets/emojis/${emoji.id}.${ext}`;
		const dl = await downloadToFile(`${DISCORD_CDN_BASE}/emojis/${emoji.id}.${ext}?size=128`, join(outDir, rel));
		exportedEmojis.push({
			id: emoji.id,
			name: emoji.name ?? `emoji_${emoji.id}`,
			animated,
			file: dl.downloaded ? rel : null,
		});
	}
	await writeJson(join(outDir, 'emojis.json'), exportedEmojis);
	console.log(`[export] ${exportedEmojis.length} emojis exportés.`);

	// 5. Stickers
	const rawStickers = rawGuild.stickers ?? [];
	const exportedStickers: Array<ExportedSticker> = [];
	for (const sticker of rawStickers) {
		const formatType = sticker.format_type ?? 1;
		// Format 1 = PNG, 2 = APNG (stored as .png), 3 = LOTTIE (.json), 4 = GIF
		let ext = 'png';
		if (formatType === 3) ext = 'json';
		if (formatType === 4) ext = 'gif';
		const rel = `assets/stickers/${sticker.id}.${ext}`;
		let file: string | null = null;
		if (formatType !== 3) {
			const dl = await downloadToFile(`${DISCORD_CDN_BASE}/stickers/${sticker.id}.${ext}`, join(outDir, rel));
			if (dl.downloaded) file = rel;
		}
		exportedStickers.push({
			id: sticker.id,
			name: sticker.name,
			description: sticker.description ?? null,
			tags: sticker.tags ?? '',
			format_type: formatType,
			file,
		});
	}
	await writeJson(join(outDir, 'stickers.json'), exportedStickers);
	console.log(`[export] ${exportedStickers.length} stickers exportés.`);

	// 6. Threads (active + archived public & private)
	const threadMap = new Map<string, ExportedThread>();
	if (!options.skipThreads) {
		try {
			const active = await requestJson<{threads: Array<DiscordApiChannel>}>(
				`${DISCORD_API_BASE}/guilds/${options.guildId}/threads/active`,
				{headers},
			);
			for (const thread of active.threads ?? []) {
				const mapped = toExportedThread(thread);
				if (mapped) threadMap.set(mapped.id, mapped);
			}
		} catch (error) {
			console.warn('[export] Impossible de lister les threads actifs:', (error as Error).message);
		}
		for (const channel of exportedChannels) {
			if (!isThreadParentChannelType(channel.type)) continue;
			if (options.onlyChannels && !options.onlyChannels.has(channel.id)) continue;
			const pub = await fetchArchivedThreads(headers, channel.id, 'public');
			const priv = await fetchArchivedThreads(headers, channel.id, 'private');
			for (const thread of [...pub, ...priv]) {
				const mapped = toExportedThread(thread);
				if (mapped) threadMap.set(mapped.id, mapped);
			}
		}
	}
	const exportedThreads = Array.from(threadMap.values());
	await writeJson(join(outDir, 'threads.json'), exportedThreads);
	console.log(`[export] ${exportedThreads.length} threads exportés.`);

	// 7. Messages, media attachments, and author avatars
	const usersPath = join(outDir, 'users.json');
	const users: Record<string, ExportedUser> = {};
	if (options.resume && existsSync(usersPath)) {
		try {
			const existingUsers = JSON.parse(await readFile(usersPath, 'utf8')) as Record<string, ExportedUser>;
			Object.assign(users, existingUsers);
		} catch {
			// Ignore corrupted partial users file and rebuild
		}
	}
	let totalMessages = 0;
	let totalAttachments = 0;
	const maxBytes = (options.maxFileMb ?? 25) * 1024 * 1024;

	const recordUser = async (user: DiscordApiUser): Promise<void> => {
		if (users[user.id]) return;
		const avatarUrl = discordAvatarUrl(user);
		let avatarFile: string | null = null;
		if (avatarUrl && !options.skipMedia) {
			const ext = user.avatar?.startsWith('a_') ? 'gif' : 'png';
			const rel = `avatars/${user.id}.${ext}`;
			const fullPath = join(outDir, rel);
			if (existsSync(fullPath)) {
				avatarFile = rel;
			} else {
				const dl = await downloadToFile(avatarUrl, fullPath, 4 * 1024 * 1024);
				if (dl.downloaded) avatarFile = rel;
			}
		}
		users[user.id] = {
			id: user.id,
			username: user.username,
			displayName: user.global_name || user.username,
			bot: user.bot ?? false,
			avatarUrl,
			avatarFile,
		};
	};

	const exportChannelMessages = async (channelId: string, label: string): Promise<void> => {
		const channelFilePath = join(outDir, 'messages', `${channelId}.jsonl`);
		if (options.resume && existsSync(channelFilePath)) {
			const existingRaw = await readFile(channelFilePath, 'utf8');
			let existingMsgCount = 0;
			let existingAttCount = 0;
			for (const line of existingRaw.split('\n')) {
				const trimmed = line.trim();
				if (!trimmed) continue;
				existingMsgCount += 1;
				try {
					const parsed = JSON.parse(trimmed) as {attachments?: Array<unknown>};
					existingAttCount += parsed.attachments?.length ?? 0;
				} catch {
					// Count line even if JSON parsing fails
				}
			}
			totalMessages += existingMsgCount;
			totalAttachments += existingAttCount;
			console.log(`[export] #${label} : déjà exporté (${existingMsgCount} messages), ignoré (--resume).`);
			return;
		}

		const rawMessages: Array<DiscordApiMessage> = [];
		let before: string | undefined;
		const limitCap = options.maxMessagesPerChannel ?? null;

		while (true) {
			const params = new URLSearchParams({limit: '100'});
			if (before) params.set('before', before);
			const url = `${DISCORD_API_BASE}/channels/${channelId}/messages?${params.toString()}`;
			let batch: Array<DiscordApiMessage>;
			try {
				batch = await requestJson<Array<DiscordApiMessage>>(url, {headers});
			} catch (error) {
				if (error instanceof HttpError && (error.status === 403 || error.status === 404)) {
					console.warn(`[export] Accès refusé ou introuvable sur ${label} (${channelId}), ignoré.`);
					return;
				}
				throw error;
			}
			if (batch.length === 0) break;
			rawMessages.push(...batch);
			if (rawMessages.length % 1000 === 0) {
				console.log(`[export] #${label} : ${rawMessages.length} messages récupérés...`);
			}
			before = batch[batch.length - 1]?.id;
			if (limitCap !== null && rawMessages.length >= limitCap) {
				rawMessages.length = limitCap;
				break;
			}
			if (batch.length < 100) break;
		}

		// Reverse to strict chronological order (oldest -> newest)
		rawMessages.reverse();
		const lines: Array<string> = [];
		let channelAttachments = 0;
		let channelMediaDownloaded = 0;

		for (const msg of rawMessages) {
			await recordUser(msg.author);
			for (const mentioned of msg.mentions ?? []) {
				await recordUser(mentioned);
			}
			const attachments: Array<ExportedAttachment> = [];
			for (const att of msg.attachments ?? []) {
				let localFile: string | null = null;
				if (!options.skipMedia) {
					const safeName = sanitizeFilename(att.filename);
					const rel = `media/${channelId}/${att.id}_${safeName}`;
					const fullPath = join(outDir, rel);
					if (existsSync(fullPath)) {
						localFile = rel;
					} else {
						const dl = await downloadToFile(att.url, fullPath, maxBytes);
						if (dl.downloaded) {
							localFile = rel;
							channelMediaDownloaded += 1;
							if (channelMediaDownloaded % 100 === 0) {
								console.log(`[export] #${label} : ${channelMediaDownloaded} pièces jointes téléchargées...`);
							}
						}
					}
				}
				totalAttachments += 1;
				channelAttachments += 1;
				attachments.push({
					id: att.id,
					filename: att.filename,
					content_type: att.content_type ?? null,
					size: att.size ?? 0,
					url: att.url,
					description: att.description ?? null,
					spoiler: att.filename.startsWith('SPOILER_'),
					localFile,
				});
			}

			const exportedMsg: ExportedMessage = {
				id: msg.id,
				channel_id: channelId,
				type: msg.type ?? 0,
				author_id: msg.author.id,
				author_name: msg.author.global_name || msg.author.username,
				author_avatar_url: discordAvatarUrl(msg.author),
				author_bot: msg.author.bot ?? false,
				content: msg.content ?? '',
				timestamp: msg.timestamp,
				edited_timestamp: msg.edited_timestamp ?? null,
				pinned: msg.pinned ?? false,
				flags: msg.flags ?? 0,
				embeds: msg.embeds ?? [],
				attachments,
				sticker_ids: (msg.sticker_items ?? []).map((s) => s.id),
				referenced_message_id: msg.message_reference?.message_id ?? null,
				referenced_channel_id: msg.message_reference?.channel_id ?? null,
				reactions: (msg.reactions ?? []).map((r) => ({
					emoji: r.emoji.name ?? r.emoji.id ?? '?',
					count: r.count,
				})),
			};
			lines.push(JSON.stringify(exportedMsg));
			totalMessages += 1;
		}

		await writeFile(channelFilePath, lines.length > 0 ? `${lines.join('\n')}\n` : '', 'utf8');
		await writeJson(usersPath, users);
		console.log(`[export] #${label} : ${lines.length} messages exportés (${channelAttachments} pièces jointes).`);
	};

	if (!options.skipMessages) {
		for (const channel of exportedChannels) {
			if (!isMessageHistoryChannelType(channel.type)) continue;
			if (options.onlyChannels && !options.onlyChannels.has(channel.id)) continue;
			await exportChannelMessages(channel.id, channel.name);
		}
		for (const thread of exportedThreads) {
			if (options.onlyChannels && !options.onlyChannels.has(thread.parent_id) && !options.onlyChannels.has(thread.id)) {
				continue;
			}
			const parentName = exportedChannels.find((c) => c.id === thread.parent_id)?.name ?? thread.parent_id;
			await exportChannelMessages(thread.id, `${parentName}/${thread.name}`);
		}
	}

	await writeJson(usersPath, users);

	const manifest: ExportManifest = {
		version: 1,
		exportedAt: new Date().toISOString(),
		sourceGuildId: exportedGuild.id,
		sourceGuildName: exportedGuild.name,
		counts: {
			roles: exportedRoles.length,
			channels: exportedChannels.length,
			threads: exportedThreads.length,
			emojis: exportedEmojis.length,
			stickers: exportedStickers.length,
			messages: totalMessages,
			attachments: totalAttachments,
			users: Object.keys(users).length,
		},
	};
	await writeJson(join(outDir, 'manifest.json'), manifest);
	console.log(`[export] Terminé ! Archive enregistrée dans ${outDir}`);
	return manifest;
}

export interface DiscordMembersExportOptions {
	botToken: string;
	guildId: string;
	outDir: string;
	skipMedia?: boolean;
}

interface DiscordApiGuildMember {
	user?: DiscordApiUser;
	nick?: string | null;
	avatar?: string | null;
	roles?: Array<string>;
	joined_at?: string | null;
}

function discordGuildMemberAvatarUrl(guildId: string, userId: string, hash: string | null | undefined): string | null {
	if (!hash) return null;
	const ext = hash.startsWith('a_') ? 'gif' : 'png';
	return `${DISCORD_CDN_BASE}/guilds/${guildId}/users/${userId}/avatars/${hash}.${ext}?size=256`;
}

export async function runDiscordMembersExport(
	options: DiscordMembersExportOptions,
): Promise<Array<ExportedGuildMember>> {
	const headers = discordHeaders(options.botToken);
	const outDir = options.outDir;
	await mkdir(outDir, {recursive: true});

	console.log(`[export-members] Récupération des membres du serveur Discord ${options.guildId}...`);
	const rawMembers: Array<DiscordApiGuildMember> = [];
	let after = '0';

	for (let page = 0; page < 500; page++) {
		const params = new URLSearchParams({limit: '1000', after});
		const url = `${DISCORD_API_BASE}/guilds/${options.guildId}/members?${params.toString()}`;
		let batch: Array<DiscordApiGuildMember>;
		try {
			batch = await requestJson<Array<DiscordApiGuildMember>>(url, {headers});
		} catch (error) {
			if (error instanceof HttpError && error.status === 403) {
				throw new Error(
					'Discord a refusé la lecture des membres (403). Active "Server Members Intent" dans le Discord Developer Portal (Bot → Privileged Gateway Intents) puis réessaie.',
				);
			}
			throw error;
		}
		if (!Array.isArray(batch) || batch.length === 0) break;
		rawMembers.push(...batch);
		const lastUserId = batch[batch.length - 1]?.user?.id;
		if (!lastUserId || batch.length < 1000) break;
		after = lastUserId;
	}

	const exportedMembers: Array<ExportedGuildMember> = [];
	for (const raw of rawMembers) {
		const user = raw.user;
		if (!user?.id) continue;
		const avatarUrl = discordAvatarUrl(user);
		let avatarFile: string | null = null;
		if (avatarUrl && !options.skipMedia) {
			const ext = user.avatar?.startsWith('a_') ? 'gif' : 'png';
			const rel = `avatars/${user.id}.${ext}`;
			const fullPath = join(outDir, rel);
			if (existsSync(fullPath)) {
				avatarFile = rel;
			} else {
				const dl = await downloadToFile(avatarUrl, fullPath, 4 * 1024 * 1024);
				if (dl.downloaded) avatarFile = rel;
			}
		}

		const guildAvatarUrl = discordGuildMemberAvatarUrl(options.guildId, user.id, raw.avatar);
		let guildAvatarFile: string | null = null;
		if (guildAvatarUrl && !options.skipMedia) {
			const ext = raw.avatar?.startsWith('a_') ? 'gif' : 'png';
			const rel = `avatars/guild_${user.id}.${ext}`;
			const fullPath = join(outDir, rel);
			if (existsSync(fullPath)) {
				guildAvatarFile = rel;
			} else {
				const dl = await downloadToFile(guildAvatarUrl, fullPath, 4 * 1024 * 1024);
				if (dl.downloaded) guildAvatarFile = rel;
			}
		}

		exportedMembers.push({
			id: user.id,
			username: user.username,
			displayName: user.global_name || user.username,
			nick: raw.nick ?? null,
			roles: raw.roles ?? [],
			joined_at: raw.joined_at ?? null,
			bot: user.bot ?? false,
			avatarUrl,
			avatarFile,
			guildAvatarUrl,
			guildAvatarFile,
		});
	}

	const membersPath = join(outDir, 'members.json');
	await writeJson(membersPath, exportedMembers);
	console.log(`[export-members] ${exportedMembers.length} membres enregistrés dans ${membersPath}.`);
	return exportedMembers;
}
