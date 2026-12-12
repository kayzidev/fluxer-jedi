// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	ENTRANCE_SOUND_EXT_TO_MIME,
	ENTRANCE_SOUND_EXTENSIONS,
	type EntranceSoundExtension,
} from '@fluxer/constants/src/EntranceSoundConstants';

export const SOUNDBOARD_MAX_SOUNDS_PER_GUILD = 40;
export const SOUNDBOARD_MAX_BYTES = 100 * 1024 * 1024;
export const SOUNDBOARD_MAX_DURATION_MS = 20_000;
/** Number of soundboard uploads processed at once per API process (each holds the file several times in memory). */
export const SOUNDBOARD_MAX_CONCURRENT_UPLOADS = 2;
export const SOUNDBOARD_MIN_DURATION_MS = 100;
export const SOUNDBOARD_NAME_MIN_LENGTH = 2;
export const SOUNDBOARD_NAME_MAX_LENGTH = 32;
export const SOUNDBOARD_EMOJI_MAX_LENGTH = 64;
export const SOUNDBOARD_VOLUME_MIN_PERCENT = 0;
export const SOUNDBOARD_VOLUME_MAX_PERCENT = 100;
export const SOUNDBOARD_VOLUME_DEFAULT_PERCENT = 100;

export type SoundboardExtension = EntranceSoundExtension;
export const SOUNDBOARD_EXTENSIONS = ENTRANCE_SOUND_EXTENSIONS;
export const SOUNDBOARD_EXT_TO_MIME = ENTRANCE_SOUND_EXT_TO_MIME;
