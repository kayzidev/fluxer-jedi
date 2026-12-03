// SPDX-License-Identifier: AGPL-3.0-or-later

import {existsSync} from 'node:fs';
import {readdir, readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';
import {requestJson} from './http.ts';
import type {ExportedGuildMember, ExportedMessage, ExportedUser, ImportState} from './types.ts';

const MAX_MESSAGES_PER_REQUEST = 10_000;
const MAX_ENTRIES_PER_REQUEST = 50;
const MAX_INLINE_AVATAR_BYTES = 512 * 1024;

export interface DiscordClaimSyncOptions {
	archiveDir: string;
	fluxerUrl: string;
	token: string;
	targetGuildId?: string | null;
	includeBots?: boolean;
	skipAvatars?: boolean;
	dryRun?: boolean;
}

export interface BuiltClaimEntry {
	discord_user_id: string;
	username: string;
	display_name: string | null;
	nick: string | null;
	role_ids: Array<string>;
	joined_at: string | null;
	avatar_url: string | null;
	avatar_data: string | null;
	messages: Array<{channel_id: string; message_id: string}>;
}

function guessImageMime(filePath: string): string {
	switch (extname(filePath).toLowerCase()) {
		case '.jpg':
		case '.jpeg':
			return 'image/jpeg';
		case '.webp':
			return 'image/webp';
		case '.gif':
			return 'image/gif';
		default:
			return 'image/png';
	}
}

async function readAvatarDataUri(archiveDir: string, relativePath: string | null): Promise<string | null> {
	if (!relativePath) return null;
	const fullPath = join(archiveDir, relativePath);
	if (!existsSync(fullPath)) return null;
	const buffer = await readFile(fullPath);
	if (buffer.byteLength === 0 || buffer.byteLength > MAX_INLINE_AVATAR_BYTES) return null;
	return `data:${guessImageMime(fullPath)};base64,${buffer.toString('base64')}`;
}

async function readMessagesJsonlDir(
	messagesDir: string,
	channelMap: Record<string, string>,
	threadMap: Record<string, string>,
	messageMap: Record<string, string>,
	messagesByAuthor: Map<string, Array<{channel_id: string; message_id: string}>>,
	usersFromMessages: Map<string, {name: string; avatarUrl: string | null; bot: boolean}>,
): Promise<void> {
	if (!existsSync(messagesDir)) return;
	const files = await readdir(messagesDir, {withFileTypes: true});
	for (const file of files) {
		if (!file.isFile() || !file.name.endsWith('.jsonl')) continue;
		const sourceContainerId = file.name.slice(0, -'.jsonl'.length);
		const fluxerChannelId = channelMap[sourceContainerId] ?? threadMap[sourceContainerId];
		if (!fluxerChannelId) continue;
		const raw = await readFile(join(messagesDir, file.name), 'utf8');
		for (const line of raw.split('\n')) {
			const trimmed = line.trim();
			if (!trimmed) continue;
			let msg: ExportedMessage;
			try {
				msg = JSON.parse(trimmed) as ExportedMessage;
			} catch {
				continue;
			}
			const fluxerMessageId = messageMap[msg.id];
			if (!fluxerMessageId) continue;
			if (!/^\d{15,25}$/.test(msg.author_id)) continue;
			let list = messagesByAuthor.get(msg.author_id);
			if (!list) {
				list = [];
				messagesByAuthor.set(msg.author_id, list);
			}
			list.push({channel_id: fluxerChannelId, message_id: fluxerMessageId});
			if (!usersFromMessages.has(msg.author_id)) {
				usersFromMessages.set(msg.author_id, {
					name: msg.author_name,
					avatarUrl: msg.author_avatar_url,
					bot: msg.author_bot,
				});
			}
		}
	}
}

export async function buildClaimEntriesFromArchive(params: {
	archiveDir: string;
	includeBots?: boolean;
	skipAvatars?: boolean;
}): Promise<{guildId: string; entries: Array<BuiltClaimEntry>; totalMessages: number}> {
	const {archiveDir, includeBots = false, skipAvatars = false} = params;
	const statePath = join(archiveDir, 'import-state.json');
	if (!existsSync(statePath)) {
		throw new Error(`Fichier introuvable : ${statePath}. Lance d'abord "import" sur cette archive.`);
	}
	const state = JSON.parse(await readFile(statePath, 'utf8')) as ImportState;
	if (!state.guildId) {
		throw new Error('import-state.json ne contient pas de guildId Fluxer.');
	}

	const usersPath = join(archiveDir, 'users.json');
	const users: Record<string, ExportedUser> = existsSync(usersPath)
		? (JSON.parse(await readFile(usersPath, 'utf8')) as Record<string, ExportedUser>)
		: {};

	const membersPath = join(archiveDir, 'members.json');
	const membersList: Array<ExportedGuildMember> = existsSync(membersPath)
		? (JSON.parse(await readFile(membersPath, 'utf8')) as Array<ExportedGuildMember>)
		: [];
	const membersById = new Map(membersList.map((member) => [member.id, member]));

	const messagesByAuthor = new Map<string, Array<{channel_id: string; message_id: string}>>();
	const usersFromMessages = new Map<string, {name: string; avatarUrl: string | null; bot: boolean}>();

	await readMessagesJsonlDir(
		join(archiveDir, 'messages'),
		state.channelMap ?? {},
		state.threadMap ?? {},
		state.messageMap ?? {},
		messagesByAuthor,
		usersFromMessages,
	);

	const allUserIds = new Set<string>([...Object.keys(users), ...membersById.keys(), ...messagesByAuthor.keys()]);

	const entries: Array<BuiltClaimEntry> = [];
	let totalMessages = 0;

	for (const discordUserId of allUserIds) {
		if (!/^\d{15,25}$/.test(discordUserId)) continue;
		const member = membersById.get(discordUserId) ?? null;
		const user = users[discordUserId] ?? null;
		const fallback = usersFromMessages.get(discordUserId) ?? null;
		const isBot = member?.bot ?? user?.bot ?? fallback?.bot ?? false;
		if (isBot && !includeBots) continue;

		const messages = messagesByAuthor.get(discordUserId) ?? [];
		const mappedRoleIds = (member?.roles ?? [])
			.map((discordRoleId) => state.roleMap?.[discordRoleId])
			.filter((roleId): roleId is string => typeof roleId === 'string' && roleId.length > 0);
		const uniqueRoleIds = [...new Set(mappedRoleIds)];

		if (messages.length === 0 && uniqueRoleIds.length === 0 && !member?.nick) {
			continue;
		}

		const username = (member?.username ?? user?.username ?? fallback?.name ?? discordUserId).slice(0, 64);
		const displayName = (member?.displayName ?? user?.displayName ?? null)?.slice(0, 64) ?? null;
		const nick = member?.nick ? member.nick.slice(0, 32) : null;
		const avatarUrl = member?.avatarUrl ?? user?.avatarUrl ?? fallback?.avatarUrl ?? null;
		const avatarFile = member?.avatarFile ?? user?.avatarFile ?? null;
		const avatarData = skipAvatars ? null : await readAvatarDataUri(archiveDir, avatarFile);

		entries.push({
			discord_user_id: discordUserId,
			username,
			display_name: displayName,
			nick,
			role_ids: uniqueRoleIds,
			joined_at: member?.joined_at ?? null,
			avatar_url: avatarUrl,
			avatar_data: avatarData,
			messages,
		});
		totalMessages += messages.length;
	}

	entries.sort((a, b) => b.messages.length - a.messages.length);
	return {guildId: state.guildId, entries, totalMessages};
}

function buildImportBatches(entries: Array<BuiltClaimEntry>): Array<Array<BuiltClaimEntry>> {
	const batches: Array<Array<BuiltClaimEntry>> = [];
	let currentBatch: Array<BuiltClaimEntry> = [];
	let currentMessageCount = 0;

	const flush = () => {
		if (currentBatch.length > 0) {
			batches.push(currentBatch);
			currentBatch = [];
			currentMessageCount = 0;
		}
	};

	for (const entry of entries) {
		if (entry.messages.length <= MAX_MESSAGES_PER_REQUEST) {
			if (
				currentBatch.length >= MAX_ENTRIES_PER_REQUEST ||
				(currentBatch.length > 0 && currentMessageCount + entry.messages.length > MAX_MESSAGES_PER_REQUEST)
			) {
				flush();
			}
			currentBatch.push(entry);
			currentMessageCount += entry.messages.length;
			continue;
		}
		flush();
		for (let offset = 0; offset < entry.messages.length; offset += MAX_MESSAGES_PER_REQUEST) {
			batches.push([
				{
					...entry,
					avatar_data: offset === 0 ? entry.avatar_data : null,
					messages: entry.messages.slice(offset, offset + MAX_MESSAGES_PER_REQUEST),
				},
			]);
		}
	}
	flush();
	return batches;
}

export async function runDiscordClaimSync(options: DiscordClaimSyncOptions): Promise<void> {
	const built = await buildClaimEntriesFromArchive({
		archiveDir: options.archiveDir,
		includeBots: options.includeBots,
		skipAvatars: options.skipAvatars,
	});
	const targetGuildId = options.targetGuildId ?? built.guildId;
	const batches = buildImportBatches(built.entries);
	const withRoles = built.entries.filter((entry) => entry.role_ids.length > 0).length;
	const withNick = built.entries.filter((entry) => entry.nick !== null).length;

	console.log(`[sync-claims] Serveur Fluxer cible : ${targetGuildId}`);
	console.log(
		`[sync-claims] ${built.entries.length} profils Discord préparés (${built.totalMessages} messages, ${withRoles} avec rôles, ${withNick} avec surnom) en ${batches.length} lot(s).`,
	);

	if (options.dryRun) {
		for (const entry of built.entries.slice(0, 15)) {
			console.log(
				`  - ${entry.username} (${entry.discord_user_id}) : ${entry.messages.length} msg, ${entry.role_ids.length} rôle(s)${entry.nick ? `, nick="${entry.nick}"` : ''}`,
			);
		}
		if (built.entries.length > 15) {
			console.log(`  ... et ${built.entries.length - 15} autre(s) profil(s).`);
		}
		console.log('[sync-claims] --dry-run actif : aucune requête envoyée.');
		return;
	}

	const apiBase = `${options.fluxerUrl.replace(/\/+$/, '')}/api/v1`;
	const headers = {Authorization: options.token};

	for (const [index, batch] of batches.entries()) {
		const res = await requestJson<{imported_entries: number; imported_messages: number}>(
			`${apiBase}/guilds/${targetGuildId}/discord-claims/import`,
			{
				method: 'POST',
				headers,
				body: {entries: batch},
			},
		);
		console.log(
			`[sync-claims] Lot ${index + 1}/${batches.length} synchronisé (${res.imported_entries} profils, ${res.imported_messages} messages).`,
		);
	}
	console.log('[sync-claims] Terminé ! Les membres peuvent maintenant récupérer leur compte Discord sur Fluxer.');
}
