// SPDX-License-Identifier: AGPL-3.0-or-later

import {z} from 'zod';

export const QuestPreference = z.strictObject({enabled: z.boolean()});

export const QuestGame = z.object({
	name: z.string().min(1).max(256),
	play_seconds: z.int().nonnegative(),
	voice_seconds: z.int().nonnegative(),
});

export const QuestResponse = z.object({
	enabled: z.boolean(),
	xp: z.int().nonnegative(),
	games: z.array(QuestGame),
	active: z.boolean(),
	together: z.boolean(),
	goal_seconds: z.int().positive(),
	reward_xp: z.int().positive(),
});
export type QuestResponse = z.infer<typeof QuestResponse>;
