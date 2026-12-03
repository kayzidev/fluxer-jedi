// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {
	DISCORD_CHANNEL_TYPES,
	mapDiscordChannelTypeToFluxer,
	maskPermissionsForFluxer,
	rewriteMessageContent,
	sanitizeEmbedsForFluxer,
	sanitizeEmojiName,
} from './transform.ts';

describe('discord-migrator transform utilities', () => {
	it('masks unsupported Discord permission bits while keeping supported ones', () => {
		const adminAndView = (1n << 3n) | (1n << 10n) | (1n << 60n);
		const masked = BigInt(maskPermissionsForFluxer(adminAndView.toString()));
		assert.equal(masked & (1n << 3n), 1n << 3n);
		assert.equal(masked & (1n << 10n), 1n << 10n);
		assert.equal(masked & (1n << 60n), 0n);
	});

	it('maps Discord channel types cleanly including stage-to-voice fallback', () => {
		assert.equal(mapDiscordChannelTypeToFluxer(DISCORD_CHANNEL_TYPES.GUILD_TEXT), 0);
		assert.equal(mapDiscordChannelTypeToFluxer(DISCORD_CHANNEL_TYPES.GUILD_STAGE_VOICE), 2);
		assert.equal(mapDiscordChannelTypeToFluxer(DISCORD_CHANNEL_TYPES.GUILD_FORUM), 15);
		assert.equal(mapDiscordChannelTypeToFluxer(999), null);
	});

	it('rewrites custom emojis, channel mentions, role mentions, and user mentions', () => {
		const rewritten = rewriteMessageContent(
			'Salut <@100> et <@!200>, regarde <#300> pour <@&400> <:jedi:500> <a:saber:600> <:missing:700>',
			{
				channelMap: {'300': '9300'},
				roleMap: {'400': '9400'},
				emojiMap: {'500': '9500', '600': '9600'},
				users: {
					'100': {
						id: '100',
						username: 'luke',
						displayName: 'Luke',
						bot: false,
						avatarUrl: null,
						avatarFile: null,
					},
					'200': {
						id: '200',
						username: 'leia',
						displayName: 'Leia',
						bot: false,
						avatarUrl: null,
						avatarFile: null,
					},
				},
			},
		);
		assert.equal(
			rewritten,
			'Salut @Luke et @Leia, regarde <#9300> pour <@&9400> <:jedi:9500> <a:saber:9600> :missing:',
		);
	});

	it('sanitizes rich embeds and drops invalid URLs or empty auto-embeds', () => {
		const embeds = sanitizeEmbedsForFluxer([
			{type: 'gifv', url: 'https://tenor.com/view/abc'},
			{
				type: 'rich',
				title: 'Annonce importante',
				description: 'Contenu',
				url: 'https://fluxer.kayzi.fr',
				color: 0x5865f2,
				footer: {text: 'Footer', icon_url: 'javascript:alert(1)'},
				fields: [{name: 'Champ', value: 'Valeur', inline: true}],
			},
		]);
		assert.equal(embeds.length, 1);
		assert.equal(embeds[0]?.title, 'Annonce importante');
		assert.equal(embeds[0]?.footer?.icon_url, undefined);
		assert.equal(embeds[0]?.fields?.[0]?.value, 'Valeur');
	});

	it('sanitizes emoji names to Fluxer rules', () => {
		assert.equal(sanitizeEmojiName('my-cool emoji!', 1), 'my_cool_emoji_');
		assert.equal(sanitizeEmojiName('a', 7), 'emoji_7');
	});
});
