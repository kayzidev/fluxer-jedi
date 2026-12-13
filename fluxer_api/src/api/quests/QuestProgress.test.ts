// SPDX-License-Identifier: AGPL-3.0-or-later

import {Progress, present, sample, setEnabled} from '@app/api/quests/QuestProgress';
import {QuestPreference} from '@fluxer/schema/src/domains/quests/QuestSchemas';
import {describe, expect, it} from 'vitest';

const game = {key: '1', name: 'A'};
const second = {key: '2', name: 'B'};
const start = Progress.parse({enabled: true});

describe('Temple quests', () => {
	it('starts disabled and rejects client awards or account overrides', () => {
		const initial = Progress.parse({});
		expect(sample(initial, game, true, 20)).toEqual(initial);
		expect(QuestPreference.safeParse({enabled: true, xp: 500}).success).toBe(false);
		expect(QuestPreference.safeParse({enabled: true, user_id: '2'}).success).toBe(false);
	});
	it('requires consecutive observations for each objective', () => {
		const solo = sample(start, game, false, 0);
		const joined = sample(solo, game, true, 20);
		const together = sample(joined, game, true, 40);
		const left = sample(together, game, false, 60);
		expect(left.games[0]).toMatchObject({play_seconds: 60, voice_seconds: 20});
		expect(sample(left, game, true, 60)).toBe(left);
		expect(sample(left, game, true, 10)).toBe(left);
	});
	it('does not backfill downtime, game switches, stops or pauses', () => {
		let state = sample(start, game, true, 0);
		state = sample(state, game, true, 200);
		state = sample(state, second, true, 220);
		state = sample(state, game, true, 240);
		state = sample(state, null, false, 250);
		state = sample(state, game, true, 260);
		state = setEnabled(setEnabled(state, false), true);
		state = sample(state, game, true, 280);
		expect(state.games.map((item) => item.play_seconds)).toEqual([0, 0]);
		expect(present(state, 311).active).toBe(false);
	});
	it('grants equal repeatable rewards with overflow and keeps XP across games', () => {
		let state = sample(start, game, true, 0);
		for (let i = 1; i <= 180; i++) state = sample(state, game, true, i * 20);
		state = sample(state, game, false, 3620);
		expect(state.xp).toBe(400);
		expect(state.games[0]).toMatchObject({play_seconds: 20, voice_seconds: 0});
		expect(sample(state, second, false, 3640).xp).toBe(400);
		expect(present(state, 3620).games[0]).not.toHaveProperty('key');
	});
	it('limits stored games without resetting lifetime XP', () => {
		let state = {...start, xp: 100};
		for (let i = 0; i < 60; i++) state = sample(state, {name: 'Game', key: String(i)}, false, i * 20);
		expect(state.games).toHaveLength(50);
		expect(state.xp).toBe(100);
	});
});
