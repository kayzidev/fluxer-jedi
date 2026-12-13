// SPDX-License-Identifier: AGPL-3.0-or-later

import {DefaultUserOnly, LoginRequired} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {present} from '@app/api/quests/QuestProgress';
import {changePreference, readProgress} from '@app/api/quests/QuestRepository';
import {ConnectionRateLimitConfigs} from '@app/api/rate_limit_configs/ConnectionRateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {QuestPreference, QuestResponse} from '@fluxer/schema/src/domains/quests/QuestSchemas';

export function QuestController(app: HonoApp) {
	app.get(
		'/users/@me/quests',
		RateLimitMiddleware(ConnectionRateLimitConfigs.CONNECTION_LIST),
		LoginRequired,
		DefaultUserOnly,
		OpenAPI({
			operationId: 'get_my_quests',
			summary: 'Get personal quests',
			description: 'Read the signed-in user’s game and voice progress.',
			responseSchema: QuestResponse,
			statusCode: 200,
			security: ['sessionToken'],
			tags: ['Connections'],
		}),
		async (ctx) => {
			const {state} = await readProgress(ctx.get('user').id);
			return ctx.json(present(state, Math.floor(Date.now() / 1000)));
		},
	);
	app.patch(
		'/users/@me/quests',
		RateLimitMiddleware(ConnectionRateLimitConfigs.CONNECTION_UPDATE),
		LoginRequired,
		DefaultUserOnly,
		Validator('json', QuestPreference),
		OpenAPI({
			operationId: 'update_my_quests',
			summary: 'Enable or pause personal quests',
			description: 'Choose whether to track verified game activity for the signed-in user.',
			responseSchema: QuestResponse,
			statusCode: 200,
			security: ['sessionToken'],
			tags: ['Connections'],
		}),
		async (ctx) => {
			const state = await changePreference(ctx.get('user').id, ctx.req.valid('json').enabled);
			return ctx.json(present(state, Math.floor(Date.now() / 1000)));
		},
	);
}
