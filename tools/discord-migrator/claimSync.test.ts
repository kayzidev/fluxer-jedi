// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {buildClaimEntriesFromArchive} from './claimSync.ts';

describe('discord-migrator claimSync', () => {
	it('builds claim entries from import-state.json, users.json, members.json, and messages/*.jsonl', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'fluxer-claim-sync-'));
		try {
			await mkdir(join(dir, 'messages'), {recursive: true});
			await mkdir(join(dir, 'avatars'), {recursive: true});

			const tinyPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
			await writeFile(join(dir, 'avatars', '111111111111111111.png'), tinyPng);

			await writeFile(
				join(dir, 'import-state.json'),
				JSON.stringify({
					version: 1,
					fluxerUrl: 'https://fluxer.kayzi.fr',
					guildId: '999000000000000001',
					guildConfigured: true,
					roleMap: {
						'200000000000000001': '800000000000000001',
						'200000000000000002': '800000000000000002',
					},
					rolesPositioned: true,
					emojiMap: {},
					stickerMap: {},
					channelMap: {'300000000000000001': '700000000000000001'},
					forumTagMap: {},
					channelsPositioned: true,
					guildRefsUpdated: true,
					webhookMap: {},
					threadMap: {'300000000000000002': '700000000000000002'},
					messageMap: {
						'400000000000000001': '600000000000000001',
						'400000000000000002': '600000000000000002',
						'400000000000000003': '600000000000000003',
					},
					completedChannels: [],
					completedThreads: [],
				}),
				'utf8',
			);

			await writeFile(
				join(dir, 'users.json'),
				JSON.stringify({
					'111111111111111111': {
						id: '111111111111111111',
						username: 'luke',
						displayName: 'Luke Skywalker',
						bot: false,
						avatarUrl: 'https://cdn.discordapp.com/avatars/111111111111111111/abc.png',
						avatarFile: 'avatars/111111111111111111.png',
					},
					'222222222222222222': {
						id: '222222222222222222',
						username: 'r2d2_bot',
						displayName: 'R2-D2',
						bot: true,
						avatarUrl: null,
						avatarFile: null,
					},
				}),
				'utf8',
			);

			await writeFile(
				join(dir, 'members.json'),
				JSON.stringify([
					{
						id: '111111111111111111',
						username: 'luke',
						displayName: 'Luke Skywalker',
						nick: 'Maître Luke',
						roles: ['200000000000000001', '200000000000000099'],
						joined_at: '2021-05-04T00:00:00.000Z',
						bot: false,
						avatarUrl: 'https://cdn.discordapp.com/avatars/111111111111111111/abc.png',
						avatarFile: 'avatars/111111111111111111.png',
						guildAvatarUrl: null,
						guildAvatarFile: null,
					},
					{
						id: '333333333333333333',
						username: 'leia',
						displayName: 'Leia Organa',
						nick: null,
						roles: ['200000000000000002'],
						joined_at: '2021-05-05T00:00:00.000Z',
						bot: false,
						avatarUrl: null,
						avatarFile: null,
						guildAvatarUrl: null,
						guildAvatarFile: null,
					},
				]),
				'utf8',
			);

			await writeFile(
				join(dir, 'messages', '300000000000000001.jsonl'),
				`${[
					JSON.stringify({
						id: '400000000000000001',
						channel_id: '300000000000000001',
						author_id: '111111111111111111',
						author_name: 'Luke Skywalker',
						author_avatar_url: null,
						author_bot: false,
					}),
					JSON.stringify({
						id: '400000000000000003',
						channel_id: '300000000000000001',
						author_id: '222222222222222222',
						author_name: 'R2-D2',
						author_avatar_url: null,
						author_bot: true,
					}),
				].join('\n')}\n`,
				'utf8',
			);

			await writeFile(
				join(dir, 'messages', '300000000000000002.jsonl'),
				`${JSON.stringify({
					id: '400000000000000002',
					channel_id: '300000000000000002',
					author_id: '111111111111111111',
					author_name: 'Luke Skywalker',
					author_avatar_url: null,
					author_bot: false,
				})}\n`,
				'utf8',
			);

			const result = await buildClaimEntriesFromArchive({archiveDir: dir});
			assert.equal(result.guildId, '999000000000000001');
			assert.equal(result.totalMessages, 2);
			assert.equal(result.entries.length, 2);

			const luke = result.entries.find((e) => e.discord_user_id === '111111111111111111');
			assert.ok(luke);
			assert.equal(luke.nick, 'Maître Luke');
			assert.deepEqual(luke.role_ids, ['800000000000000001']);
			assert.equal(luke.messages.length, 2);
			assert.deepEqual(luke.messages, [
				{channel_id: '700000000000000001', message_id: '600000000000000001'},
				{channel_id: '700000000000000002', message_id: '600000000000000002'},
			]);
			assert.ok(luke.avatar_data?.startsWith('data:image/png;base64,'));

			// Leia has 0 messages but has a mapped role, so she is included
			const leia = result.entries.find((e) => e.discord_user_id === '333333333333333333');
			assert.ok(leia);
			assert.equal(leia.messages.length, 0);
			assert.deepEqual(leia.role_ids, ['800000000000000002']);

			// Bot excluded by default
			assert.equal(
				result.entries.find((e) => e.discord_user_id === '222222222222222222'),
				undefined,
			);
		} finally {
			await rm(dir, {recursive: true, force: true});
		}
	});
});
