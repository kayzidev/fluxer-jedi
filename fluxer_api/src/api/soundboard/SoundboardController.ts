// SPDX-License-Identifier: AGPL-3.0-or-later

import {createChannelID, createGuildID} from '@app/api/BrandedTypes';
import {LoginRequired} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {RequestBodyLimit} from '@app/api/middleware/RequestBodyLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import {SOUNDBOARD_CREATE_BODY_LIMIT_BYTES} from '@app/api/soundboard/SoundboardAudio';
import {createSoundboardSoundID} from '@app/api/soundboard/SoundboardIds';
import type {GuildSoundboardSound} from '@app/api/soundboard/SoundboardModel';
import {soundboardCdnUrl} from '@app/api/soundboard/SoundboardService';
import {getSoundboardService} from '@app/api/soundboard/SoundboardServiceSingleton';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {ChannelIdParam, GuildIdParam} from '@fluxer/schema/src/domains/common/CommonParamSchemas';
import {
	GuildIdSoundboardSoundIdParam,
	SoundboardPlayRequest,
	SoundboardSoundCreateRequest,
	SoundboardSoundListResponse,
	SoundboardSoundResponse,
	SoundboardSoundUpdateRequest,
} from '@fluxer/schema/src/domains/guild/SoundboardSchemas';

function serializeSound(sound: GuildSoundboardSound) {
	return {
		id: sound.soundId.toString(),
		guild_id: sound.guildId.toString(),
		name: sound.name,
		emoji: sound.emoji,
		volume: sound.volume,
		hash: sound.hash,
		extension: sound.extension as 'mp3' | 'ogg' | 'm4a' | 'wav',
		content_type: sound.contentType,
		duration_ms: sound.durationMs,
		size_bytes: sound.sizeBytes,
		url: soundboardCdnUrl(sound),
		creator_id: sound.creatorId.toString(),
		created_at: sound.createdAt.toISOString(),
	};
}

export function SoundboardController(app: HonoApp) {
	app.get(
		'/guilds/:guild_id/soundboard-sounds',
		RateLimitMiddleware(RateLimitConfigs.GUILD_SOUNDBOARD_LIST),
		LoginRequired,
		Validator('param', GuildIdParam),
		OpenAPI({
			operationId: 'list_guild_soundboard_sounds',
			summary: 'List guild soundboard sounds',
			responseSchema: SoundboardSoundListResponse,
			statusCode: 200,
			security: ['botToken', 'bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description: 'Lists the soundboard sounds of a guild. The caller must be a member of the guild.',
		}),
		async (ctx) => {
			const guildId = createGuildID(ctx.req.valid('param').guild_id);
			const sounds = await getSoundboardService().list({userId: ctx.get('user').id, guildId});
			return ctx.json({sounds: sounds.map(serializeSound)}, 200);
		},
	);
	app.post(
		'/guilds/:guild_id/soundboard-sounds',
		RateLimitMiddleware(RateLimitConfigs.GUILD_SOUNDBOARD_WRITE),
		RequestBodyLimit(SOUNDBOARD_CREATE_BODY_LIMIT_BYTES),
		LoginRequired,
		Validator('param', GuildIdParam),
		Validator('json', SoundboardSoundCreateRequest),
		OpenAPI({
			operationId: 'create_guild_soundboard_sound',
			summary: 'Create guild soundboard sound',
			requestSchema: SoundboardSoundCreateRequest,
			responseSchema: SoundboardSoundResponse,
			statusCode: 201,
			security: ['botToken', 'bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description:
				'Uploads an audio clip (up to 20 seconds and 100 MB, base64-encoded in the JSON body) to the guild soundboard. Requires create_expressions. Format, size and duration are validated server-side.',
		}),
		async (ctx) => {
			const user = ctx.get('user');
			const guildId = createGuildID(ctx.req.valid('param').guild_id);
			const {name, emoji, volume, audio} = ctx.req.valid('json');
			const sound = await getSoundboardService().create({userId: user.id, guildId, name, emoji, volume, audio});
			return ctx.json(serializeSound(sound), 201);
		},
	);
	app.patch(
		'/guilds/:guild_id/soundboard-sounds/:sound_id',
		RateLimitMiddleware(RateLimitConfigs.GUILD_SOUNDBOARD_WRITE),
		LoginRequired,
		Validator('param', GuildIdSoundboardSoundIdParam),
		Validator('json', SoundboardSoundUpdateRequest),
		OpenAPI({
			operationId: 'update_guild_soundboard_sound',
			summary: 'Update guild soundboard sound',
			requestSchema: SoundboardSoundUpdateRequest,
			responseSchema: SoundboardSoundResponse,
			statusCode: 200,
			security: ['botToken', 'bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description:
				'Updates the name, emoji or volume of a soundboard sound. Requires create_expressions for your own sounds, manage_expressions for others.',
		}),
		async (ctx) => {
			const user = ctx.get('user');
			const {guild_id, sound_id} = ctx.req.valid('param');
			const {name, emoji, volume} = ctx.req.valid('json');
			const sound = await getSoundboardService().update({
				userId: user.id,
				guildId: createGuildID(guild_id),
				soundId: createSoundboardSoundID(sound_id),
				name,
				emoji,
				volume,
			});
			return ctx.json(serializeSound(sound), 200);
		},
	);
	app.delete(
		'/guilds/:guild_id/soundboard-sounds/:sound_id',
		RateLimitMiddleware(RateLimitConfigs.GUILD_SOUNDBOARD_WRITE),
		LoginRequired,
		Validator('param', GuildIdSoundboardSoundIdParam),
		OpenAPI({
			operationId: 'delete_guild_soundboard_sound',
			summary: 'Delete guild soundboard sound',
			responseSchema: null,
			statusCode: 204,
			security: ['botToken', 'bearerToken', 'sessionToken'],
			tags: ['Guilds'],
			description:
				'Deletes a soundboard sound. Requires create_expressions for your own sounds, manage_expressions for others.',
		}),
		async (ctx) => {
			const {guild_id, sound_id} = ctx.req.valid('param');
			await getSoundboardService().delete({
				userId: ctx.get('user').id,
				guildId: createGuildID(guild_id),
				soundId: createSoundboardSoundID(sound_id),
			});
			return ctx.body(null, 204);
		},
	);
	app.post(
		'/voice/channels/:channel_id/soundboard',
		RateLimitMiddleware(RateLimitConfigs.VOICE_SOUNDBOARD_PLAY),
		RateLimitMiddleware(RateLimitConfigs.VOICE_SOUNDBOARD_PLAY_CHANNEL),
		LoginRequired,
		Validator('param', ChannelIdParam),
		Validator('json', SoundboardPlayRequest),
		OpenAPI({
			operationId: 'play_soundboard_sound',
			summary: 'Play a soundboard sound in a voice channel',
			requestSchema: SoundboardPlayRequest,
			responseSchema: null,
			statusCode: 204,
			security: ['bearerToken', 'sessionToken'],
			tags: ['Voice'],
			description:
				'Fans out a SOUNDBOARD_SOUND_PLAY gateway event to everyone connected to the voice channel. The caller must be connected to the channel and hold connect and speak there. Clients fetch and play the audio locally.',
		}),
		async (ctx) => {
			const {sound_id} = ctx.req.valid('json');
			await getSoundboardService().play({
				userId: ctx.get('user').id,
				channelId: createChannelID(ctx.req.valid('param').channel_id),
				soundId: createSoundboardSoundID(sound_id),
			});
			return ctx.body(null, 204);
		},
	);
}
