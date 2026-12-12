// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	SOUNDBOARD_EMOJI_MAX_LENGTH,
	SOUNDBOARD_EXTENSIONS,
	SOUNDBOARD_MAX_BYTES,
	SOUNDBOARD_MAX_DURATION_MS,
	SOUNDBOARD_NAME_MAX_LENGTH,
	SOUNDBOARD_NAME_MIN_LENGTH,
	SOUNDBOARD_VOLUME_MAX_PERCENT,
	SOUNDBOARD_VOLUME_MIN_PERCENT,
} from '@fluxer/constants/src/SoundboardConstants';
import {createBase64StringType} from '@fluxer/schema/src/primitives/FileValidators';
import {createStringType, SnowflakeStringType, SnowflakeType} from '@fluxer/schema/src/primitives/SchemaPrimitives';
import {z} from 'zod';

const SOUNDBOARD_BASE64_MAX_CHARS = Math.ceil((SOUNDBOARD_MAX_BYTES * 4) / 3) + 32;

const SoundboardVolumeType = z
	.number()
	.int()
	.min(SOUNDBOARD_VOLUME_MIN_PERCENT)
	.max(SOUNDBOARD_VOLUME_MAX_PERCENT)
	.describe('Playback volume as a percentage');

export const SoundboardSoundCreateRequest = z.object({
	name: createStringType(SOUNDBOARD_NAME_MIN_LENGTH, SOUNDBOARD_NAME_MAX_LENGTH).describe('Display name of the sound'),
	emoji: createStringType(1, SOUNDBOARD_EMOJI_MAX_LENGTH).nullish().describe('Unicode emoji shown next to the sound'),
	volume: SoundboardVolumeType.optional(),
	audio: createBase64StringType(1, SOUNDBOARD_BASE64_MAX_CHARS).describe('Base64-encoded audio bytes'),
});

export type SoundboardSoundCreateRequest = z.infer<typeof SoundboardSoundCreateRequest>;

export const SoundboardSoundUpdateRequest = z.object({
	name: createStringType(SOUNDBOARD_NAME_MIN_LENGTH, SOUNDBOARD_NAME_MAX_LENGTH).optional(),
	emoji: createStringType(1, SOUNDBOARD_EMOJI_MAX_LENGTH).nullish(),
	volume: SoundboardVolumeType.optional(),
});

export type SoundboardSoundUpdateRequest = z.infer<typeof SoundboardSoundUpdateRequest>;

export const SoundboardSoundResponse = z.object({
	id: SnowflakeStringType,
	guild_id: SnowflakeStringType,
	name: z.string(),
	emoji: z.string().nullable(),
	volume: SoundboardVolumeType,
	hash: z.string(),
	extension: z.enum(SOUNDBOARD_EXTENSIONS),
	content_type: z.string(),
	duration_ms: z.number().int().min(0).max(SOUNDBOARD_MAX_DURATION_MS),
	size_bytes: z.number().int().min(0).max(SOUNDBOARD_MAX_BYTES),
	url: z.url(),
	creator_id: SnowflakeStringType,
	created_at: z.iso.datetime(),
});

export type SoundboardSoundResponse = z.infer<typeof SoundboardSoundResponse>;

export const SoundboardSoundListResponse = z.object({
	sounds: z.array(SoundboardSoundResponse),
});

export type SoundboardSoundListResponse = z.infer<typeof SoundboardSoundListResponse>;

export const SoundboardPlayRequest = z.object({
	sound_id: SnowflakeType,
});

export type SoundboardPlayRequest = z.infer<typeof SoundboardPlayRequest>;

export const GuildIdSoundboardSoundIdParam = z.object({
	guild_id: SnowflakeType,
	sound_id: SnowflakeType,
});

export type GuildIdSoundboardSoundIdParam = z.infer<typeof GuildIdSoundboardSoundIdParam>;
