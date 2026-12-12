// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	createCustomNameplate,
	deleteCustomNameplate,
	getNameplateCatalog,
	importNameplatesFromElwey,
	updateCustomNameplate,
} from '@app/api/instance/nameplates/NameplateCatalogService';
import {DefaultUserOnly, LoginRequired, StaffOnly} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {
	CreateNameplateRequest,
	ImportNameplatesResponse,
	NameplateCatalogResponse,
	NameplateDefinitionSchema,
	NameplateIdParam,
	UpdateNameplateRequest,
} from '@fluxer/schema/src/domains/instance/NameplateSchemas';

export function NameplateController(app: HonoApp): void {
	app.get(
		'/instance/nameplates',
		RateLimitMiddleware(RateLimitConfigs.INSTANCE_BADGES),
		OpenAPI({
			operationId: 'list_instance_nameplates',
			summary: 'List available member list nameplates',
			responseSchema: NameplateCatalogResponse,
			statusCode: 200,
			security: [],
			tags: ['Instance'],
			description: 'Lists all built-in and custom member list nameplate styles configured on this instance.',
		}),
		async (ctx) => {
			const catalog = await getNameplateCatalog();
			return ctx.json(catalog, 200);
		},
	);

	app.post(
		'/instance/nameplates',
		RateLimitMiddleware(RateLimitConfigs.THEME_SHARE_CREATE),
		LoginRequired,
		DefaultUserOnly,
		OpenAPI({
			operationId: 'create_instance_nameplate',
			summary: 'Create a custom member list nameplate style',
			responseSchema: NameplateDefinitionSchema,
			statusCode: 201,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Instance'],
			description: 'Creates a new custom nameplate style (CSS gradient/animation, uploaded image/GIF, or video URL).',
		}),
		Validator('json', CreateNameplateRequest),
		async (ctx) => {
			const user = ctx.get('user');
			const payload = ctx.req.valid('json');
			const created = await createCustomNameplate(payload, user);
			return ctx.json(created, 201);
		},
	);

	app.post(
		'/instance/nameplates/import/elwey',
		RateLimitMiddleware(RateLimitConfigs.THEME_SHARE_CREATE),
		LoginRequired,
		DefaultUserOnly,
		StaffOnly,
		OpenAPI({
			operationId: 'import_elwey_nameplates',
			summary: 'Import nameplates catalog from elwey.fr',
			responseSchema: ImportNameplatesResponse,
			statusCode: 200,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Instance'],
			description:
				'Fetches the latest nameplates catalog (WebM animations, static PNG fallbacks, categories, and palettes) from https://elwey.fr/api/collectibles and merges them idempotently into this instance catalog. Requires instance staff access.',
		}),
		async (ctx) => {
			const result = await importNameplatesFromElwey();
			return ctx.json(result, 200);
		},
	);

	app.patch(
		'/instance/nameplates/:nameplate_id',
		RateLimitMiddleware(RateLimitConfigs.THEME_SHARE_CREATE),
		LoginRequired,
		DefaultUserOnly,
		OpenAPI({
			operationId: 'update_instance_nameplate',
			summary: 'Update a custom member list nameplate style',
			responseSchema: NameplateDefinitionSchema,
			statusCode: 200,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Instance'],
			description:
				'Updates an existing custom nameplate style on this instance. Only its creator or instance staff can update it.',
		}),
		Validator('param', NameplateIdParam),
		Validator('json', UpdateNameplateRequest),
		async (ctx) => {
			const user = ctx.get('user');
			const {nameplate_id} = ctx.req.valid('param');
			const payload = ctx.req.valid('json');
			const updated = await updateCustomNameplate(nameplate_id, payload, user);
			return ctx.json(updated, 200);
		},
	);

	app.delete(
		'/instance/nameplates/:nameplate_id',
		RateLimitMiddleware(RateLimitConfigs.THEME_SHARE_CREATE),
		LoginRequired,
		DefaultUserOnly,
		OpenAPI({
			operationId: 'delete_instance_nameplate',
			summary: 'Delete a custom member list nameplate style',
			responseSchema: null,
			statusCode: 204,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Instance'],
			description:
				'Deletes a custom nameplate style from this instance. Only its creator or instance staff can delete it.',
		}),
		Validator('param', NameplateIdParam),
		async (ctx) => {
			const user = ctx.get('user');
			const {nameplate_id} = ctx.req.valid('param');
			await deleteCustomNameplate(nameplate_id, user);
			return ctx.body(null, 204);
		},
	);
}
