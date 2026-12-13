// SPDX-License-Identifier: AGPL-3.0-or-later

import {QuestGame, type QuestResponse} from '@fluxer/schema/src/domains/quests/QuestSchemas';
import {z} from 'zod';

const GOAL = 30 * 60;
const REWARD = 100;
// The presence worker samples every 20 seconds. Never backfill missed polls.
const MAX_GAP = 30;
const MAX_GAMES = 50;

export const Progress = z.object({
	enabled: z.boolean().default(false),
	xp: z.int().nonnegative().default(0),
	games: z.array(QuestGame.extend({key: z.string()})).default([]),
	sampled: z.int().nullable().default(null),
	together: z.boolean().default(false),
});
export type Progress = z.infer<typeof Progress>;

export function setEnabled(state: Progress, enabled: boolean): Progress {
	if (state.enabled === enabled) return state;
	return {...state, enabled, sampled: null, together: false};
}

export function sample(
	state: Progress,
	game: {key: string; name: string} | null,
	together: boolean,
	now: number,
): Progress {
	if (!state.enabled || (state.sampled !== null && now <= state.sampled)) return state;
	if (!game) return {...state, sampled: null, together: false};
	const previous = state.games.find((entry) => entry.key === game.key);
	const gap = state.sampled === null ? 0 : now - state.sampled;
	const elapsed = previous && previous === state.games[0] && gap <= MAX_GAP ? gap : 0;
	const play = (previous?.play_seconds ?? 0) + elapsed;
	const voice = (previous?.voice_seconds ?? 0) + (state.together && together ? elapsed : 0);
	const current = {...game, play_seconds: play % GOAL, voice_seconds: voice % GOAL};
	return {
		...state,
		sampled: now,
		together,
		xp: state.xp + REWARD * (Math.floor(play / GOAL) + Math.floor(voice / GOAL)),
		games: [current, ...state.games.filter((entry) => entry !== previous)].slice(0, MAX_GAMES),
	};
}

export function present(state: Progress, now: number): QuestResponse {
	const active = state.enabled && state.sampled !== null && now - state.sampled <= MAX_GAP;
	return {
		enabled: state.enabled,
		xp: state.xp,
		active,
		together: active && state.together,
		games: state.games.map(({name, play_seconds, voice_seconds}) => ({name, play_seconds, voice_seconds})),
		goal_seconds: GOAL,
		reward_xp: REWARD,
	};
}
