// SPDX-License-Identifier: AGPL-3.0-or-later

import {createAuthHarness, createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {createUserID} from '@app/api/BrandedTypes';
import {readProgress, saveProgress} from '@app/api/quests/QuestRepository';
import {syncQuests} from '@app/api/quests/QuestSync';
import {createBuilder, createBuilderWithoutAuth} from '@app/api/test/TestRequestBuilder';
import type {QuestResponse} from '@fluxer/schema/src/domains/quests/QuestSchemas';
import {expect, it} from 'vitest';

it('isolates accounts and credits distinct humans only while enabled', async () => {
	const harness = await createAuthHarness();
	try {
		const player = await createTestAccount(harness);
		const other = await createTestAccount(harness);
		const id = createUserID(BigInt(player.userId));
		const path = '/users/@me/quests';
		const read = (token: string) => createBuilder<QuestResponse>(harness, token).get(path).execute();
		const toggle = (enabled: boolean) =>
			createBuilder<QuestResponse>(harness, player.token).patch(path).body({enabled}).execute();
		await createBuilderWithoutAuth(harness).get(path).expect(401).execute();
		expect((await read(player.token)).enabled).toBe(false);
		expect((await toggle(true)).enabled).toBe(true);
		expect((await read(other.token)).enabled).toBe(false);
		const games = new Map([[id, {name: 'Game', provider_id: 'steam', type: 0}]]);
		let bot = true;
		const members = [player.userId, player.userId];
		const tick = (now: number) =>
			syncQuests(
				games,
				{
					liveKitService: {
						listServers: () => [{regionId: 'a', serverId: 'b'}],
						listRooms: async () => ({status: 'ok', rooms: [{name: 'guild_1_channel_2', numParticipants: 2}]}),
					},
					gatewayService: {
						getVoiceStatesForChannel: async () => ({
							voiceStates: members.map((userId, index) => ({userId, connectionId: String(index), channelId: '2'})),
						}),
					},
					userRepository: {findUnique: async (userId) => ({isBot: userId !== id && bot})},
				},
				now,
			);
		await tick(0);
		members[1] = other.userId;
		await tick(20);
		bot = false;
		await tick(40);
		await tick(60);
		expect((await read(player.token)).games).toEqual([{name: 'Game', play_seconds: 60, voice_seconds: 20}]);
		const stale = await readProgress(id);
		await toggle(false);
		expect(await saveProgress(id, stale.raw, {...stale.state, xp: 500})).toBe(false);
		await tick(80);
		expect(await read(player.token)).toMatchObject({enabled: false, xp: 0, games: [{play_seconds: 60}]});
		expect((await read(other.token)).games).toEqual([]);
	} finally {
		await harness.shutdown();
	}
});
