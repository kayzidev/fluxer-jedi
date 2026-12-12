// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	getAvatarDecorations,
	importAvatarDecorationsFromElwey,
	putAvatarDecorations,
} from '@app/api/instance/AvatarDecorationCatalog';
import {DefaultUserOnly, LoginRequired, StaffOnly} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {
	AvatarDecorationCatalog,
	AvatarDecorationImport,
	ImportAvatarDecorationsResponse,
} from '@fluxer/schema/src/domains/instance/AvatarDecorationSchemas';

export function AvatarDecorationController(app: HonoApp): void {
	app.get(
		'/instance/avatar-decorations',
		RateLimitMiddleware(RateLimitConfigs.INSTANCE_BADGES),
		OpenAPI({
			operationId: 'list_avatar_decorations',
			summary: 'List avatar decorations',
			responseSchema: AvatarDecorationCatalog,
			statusCode: 200,
			security: [],
			tags: ['Instance'],
			description: 'Lists the avatar decorations hosted on this instance.',
		}),
		async (ctx) => ctx.json(await getAvatarDecorations()),
	);
	app.put(
		'/instance/avatar-decorations',
		RateLimitMiddleware(RateLimitConfigs.THEME_SHARE_CREATE),
		LoginRequired,
		DefaultUserOnly,
		StaffOnly,
		Validator('json', AvatarDecorationImport),
		OpenAPI({
			operationId: 'replace_avatar_decorations',
			summary: 'Replace the avatar decoration catalog',
			responseSchema: AvatarDecorationCatalog,
			statusCode: 200,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Instance'],
			description:
				'Sets the catalog for avatar decoration media hosted on this instance. Requires instance staff access.',
		}),
		async (ctx) => {
			await putAvatarDecorations(ctx.req.valid('json'));
			return ctx.json(await getAvatarDecorations());
		},
	);
	app.post(
		'/instance/avatar-decorations/import/elwey',
		RateLimitMiddleware(RateLimitConfigs.THEME_SHARE_CREATE),
		LoginRequired,
		DefaultUserOnly,
		StaffOnly,
		OpenAPI({
			operationId: 'import_elwey_avatar_decorations',
			summary: 'Import avatar decorations catalog from elwey.fr',
			responseSchema: ImportAvatarDecorationsResponse,
			statusCode: 200,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Instance'],
			description:
				'Fetches the latest avatar decorations catalog metadata from https://elwey.fr/api/collectibles and merges them idempotently into this instance catalog. Requires instance staff access.',
		}),
		async (ctx) => {
			const result = await importAvatarDecorationsFromElwey();
			return ctx.json(result, 200);
		},
	);
}
