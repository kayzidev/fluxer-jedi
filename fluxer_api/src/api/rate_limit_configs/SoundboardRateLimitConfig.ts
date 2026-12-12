// SPDX-License-Identifier: AGPL-3.0-or-later

import type {RouteRateLimitConfig} from '@app/api/middleware/RateLimitMiddleware';
import {ms} from 'itty-time';

export const SoundboardRateLimitConfigs = {
	GUILD_SOUNDBOARD_LIST: {
		bucket: 'guild:soundboard:list::guild_id',
		config: {limit: 30, windowMs: ms('10 seconds')},
	} as RouteRateLimitConfig,
	GUILD_SOUNDBOARD_WRITE: {
		bucket: 'guild:soundboard:write::guild_id',
		config: {limit: 10, windowMs: ms('60 seconds')},
	} as RouteRateLimitConfig,
	VOICE_SOUNDBOARD_PLAY: {
		bucket: 'voice:soundboard:play::user_id::channel_id',
		config: {limit: 5, windowMs: ms('10 seconds')},
	} as RouteRateLimitConfig,
	VOICE_SOUNDBOARD_PLAY_CHANNEL: {
		bucket: 'voice:soundboard:play_channel::channel_id',
		config: {limit: 20, windowMs: ms('10 seconds')},
	} as RouteRateLimitConfig,
};
