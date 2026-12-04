// SPDX-License-Identifier: AGPL-3.0-or-later

import {getAvatarDecorations, putAvatarDecorations} from '@app/api/instance/AvatarDecorationCatalog';
import {DefaultUserOnly, LoginRequired} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {UserFlags} from '@fluxer/constants/src/UserConstants';
import {MissingAccessError} from '@fluxer/errors/src/domains/core/MissingAccessError';
import {
	AvatarDecorationCatalog,
	AvatarDecorationImport,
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
		Validator('json', AvatarDecorationImport),
		OpenAPI({
			operationId: 'replace_avatar_decorations',
			summary: 'Replace the avatar decoration catalog',
			responseSchema: AvatarDecorationCatalog,
			statusCode: 200,
			security: ['sessionToken'],
			tags: ['Instance'],
			description: 'Sets the catalog for media already hosted on this instance. Requires staff access.',
		}),
		async (ctx) => {
			if ((ctx.get('user').flags & UserFlags.STAFF) === 0n) throw new MissingAccessError();
			await putAvatarDecorations(ctx.req.valid('json'));
			return ctx.json(await getAvatarDecorations());
		},
	);
}
