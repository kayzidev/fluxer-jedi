// SPDX-License-Identifier: AGPL-3.0-or-later

import {createGuildID} from '@app/api/BrandedTypes';
import {DiscordClaimService} from '@app/api/guild/services/DiscordClaimService';
import {LoginRequired} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {RequestBodyLimit} from '@app/api/middleware/RequestBodyLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {GuildIdParam} from '@fluxer/schema/src/domains/common/CommonParamSchemas';
import {
	DiscordClaimExecuteRequest,
	DiscordClaimExecuteResponse,
	DiscordClaimImportRequest,
	DiscordClaimImportResponse,
	DiscordClaimStatusResponse,
} from '@fluxer/schema/src/domains/guild/DiscordClaimSchemas';

const DISCORD_CLAIM_IMPORT_MAX_BODY_BYTES = 16 * 1024 * 1024;

export function DiscordClaimController(app: HonoApp) {
	app.post(
		'/guilds/:guild_id/discord-claims/import',
		RequestBodyLimit(DISCORD_CLAIM_IMPORT_MAX_BODY_BYTES),
		RateLimitMiddleware(RateLimitConfigs.GUILD_UPDATE),
		LoginRequired,
		Validator('param', GuildIdParam),
		Validator('json', DiscordClaimImportRequest),
		OpenAPI({
			operationId: 'import_guild_discord_claims',
			summary: 'Import Discord member claim records',
			responseSchema: DiscordClaimImportResponse,
			statusCode: 200,
			security: ['botToken', 'bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description:
				'Uploads imported Discord member profiles and message references for a guild so arriving users can reclaim their imported messages, roles, and profile via Discord OAuth2. Requires MANAGE_GUILD.',
		}),
		async (ctx) => {
			const userId = ctx.get('user').id;
			const guildId = createGuildID(ctx.req.valid('param').guild_id);
			const data = ctx.req.valid('json');
			const service = new DiscordClaimService({
				guildService: ctx.get('guildService'),
				channelRepository: ctx.get('channelRepository'),
				connectionService: ctx.get('connectionService'),
				instanceConfigRepository: ctx.get('instanceConfigRepository'),
				userService: ctx.get('userService'),
			});
			return ctx.json(await service.importClaims({userId, guildId, data}));
		},
	);

	app.get(
		'/guilds/:guild_id/discord-claim',
		RateLimitMiddleware(RateLimitConfigs.GUILD_MEMBERS),
		LoginRequired,
		Validator('param', GuildIdParam),
		OpenAPI({
			operationId: 'get_guild_discord_claim_status',
			summary: 'Check Discord account claim status for the current user',
			responseSchema: DiscordClaimStatusResponse,
			statusCode: 200,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description:
				'Returns whether Discord account claiming is active on this guild and previews any unclaimed Discord profile matching the current user verified Discord OAuth connection.',
		}),
		async (ctx) => {
			const userId = ctx.get('user').id;
			const guildId = createGuildID(ctx.req.valid('param').guild_id);
			const service = new DiscordClaimService({
				guildService: ctx.get('guildService'),
				channelRepository: ctx.get('channelRepository'),
				connectionService: ctx.get('connectionService'),
				instanceConfigRepository: ctx.get('instanceConfigRepository'),
				userService: ctx.get('userService'),
			});
			return ctx.json(await service.getClaimStatus({userId, guildId}));
		},
	);

	app.post(
		'/guilds/:guild_id/discord-claim',
		RateLimitMiddleware(RateLimitConfigs.GUILD_MEMBER_UPDATE),
		LoginRequired,
		Validator('param', GuildIdParam),
		Validator('json', DiscordClaimExecuteRequest),
		OpenAPI({
			operationId: 'execute_guild_discord_claim',
			summary: 'Claim imported Discord messages and profile on this guild',
			responseSchema: DiscordClaimExecuteResponse,
			statusCode: 200,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description:
				'Reattributes imported webhook messages and restores mapped roles, nickname, display name, and avatar for the authenticated user verified via Discord OAuth2.',
		}),
		async (ctx) => {
			const user = ctx.get('user');
			const authSession = ctx.get('authSession');
			const guildId = createGuildID(ctx.req.valid('param').guild_id);
			const options = ctx.req.valid('json');
			const requestCache = ctx.get('requestCache');
			const service = new DiscordClaimService({
				guildService: ctx.get('guildService'),
				channelRepository: ctx.get('channelRepository'),
				connectionService: ctx.get('connectionService'),
				instanceConfigRepository: ctx.get('instanceConfigRepository'),
				userService: ctx.get('userService'),
			});
			return ctx.json(
				await service.executeClaim({
					user,
					authSession,
					guildId,
					options,
					request: ctx.req.raw,
					requestCache,
				}),
			);
		},
	);
}
