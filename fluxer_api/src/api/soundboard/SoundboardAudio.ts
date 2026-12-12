// SPDX-License-Identifier: AGPL-3.0-or-later

import crypto from 'node:crypto';
import type {IMediaService} from '@app/api/infrastructure/IMediaService';
import {
	entranceSoundExtensionFromFormat,
	entranceSoundExtensionFromMime,
} from '@fluxer/constants/src/EntranceSoundConstants';
import {
	SOUNDBOARD_EXT_TO_MIME,
	SOUNDBOARD_MAX_BYTES,
	SOUNDBOARD_MAX_CONCURRENT_UPLOADS,
	SOUNDBOARD_MAX_DURATION_MS,
	SOUNDBOARD_MIN_DURATION_MS,
	type SoundboardExtension,
} from '@fluxer/constants/src/SoundboardConstants';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';

export interface ValidatedSoundboardAudio {
	bytes: Buffer;
	base64: string;
	extension: SoundboardExtension;
	contentType: string;
	durationMs: number;
	hash: string;
}

const waiters: Array<() => void> = [];
let activeUploads = 0;

/**
 * Soundboard uploads arrive as base64 JSON, so one 100 MB clip briefly costs several hundred MB of memory
 * (base64 string, decoded buffer, copy sent to the media service). Cap how many run at the same time.
 */
export async function withSoundboardUploadSlot<T>(task: () => Promise<T>): Promise<T> {
	if (activeUploads >= SOUNDBOARD_MAX_CONCURRENT_UPLOADS) {
		await new Promise<void>((resolve) => waiters.push(resolve));
	} else {
		activeUploads += 1;
	}
	try {
		return await task();
	} finally {
		const next = waiters.shift();
		if (next) next();
		else activeUploads -= 1;
	}
}

/** Largest request body accepted by the create route: base64 of the biggest clip plus the JSON envelope. */
export const SOUNDBOARD_CREATE_BODY_LIMIT_BYTES = 4 * Math.ceil(SOUNDBOARD_MAX_BYTES / 3) + 1024 * 1024;

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Validates an uploaded soundboard clip entirely server-side: size, real container format
 * (detected by the media service, never the client-declared type) and duration.
 */
export async function validateSoundboardAudio(
	mediaService: IMediaService,
	rawBase64: string,
): Promise<ValidatedSoundboardAudio> {
	const base64 = rawBase64.includes(',') ? (rawBase64.split(',')[1] ?? '') : rawBase64;
	if (base64.length === 0 || base64.length % 4 === 1 || !BASE64_RE.test(base64)) {
		throw InputValidationError.create('audio', 'Audio must be valid base64.');
	}
	const bytes = Buffer.from(base64, 'base64');
	if (bytes.length === 0) {
		throw InputValidationError.create('audio', 'Audio must not be empty.');
	}
	if (bytes.length > SOUNDBOARD_MAX_BYTES) {
		throw InputValidationError.create('audio', `Audio must be at most ${SOUNDBOARD_MAX_BYTES / (1024 * 1024)} MB.`);
	}
	const metadata = await mediaService.getMetadata({type: 'base64', base64, version: 2, nsfw: 'allow'});
	if (!metadata) {
		throw InputValidationError.create('audio', 'Unsupported or unreadable audio file.');
	}
	const extension =
		entranceSoundExtensionFromFormat(metadata.format) ?? entranceSoundExtensionFromMime(metadata.content_type);
	if (!extension) {
		throw InputValidationError.create('audio', 'Audio must be mp3, ogg, m4a or wav.');
	}
	const metadataDuration =
		typeof metadata.duration === 'number' && Number.isFinite(metadata.duration) && metadata.duration > 0
			? metadata.duration
			: null;
	const durationSeconds = (await mediaService.getAudioDurationSeconds(base64)) ?? metadataDuration;
	if (durationSeconds == null) {
		throw InputValidationError.create('audio', 'Could not determine the audio duration.');
	}
	const durationMs = Math.round(durationSeconds * 1000);
	if (durationMs > SOUNDBOARD_MAX_DURATION_MS || durationMs < SOUNDBOARD_MIN_DURATION_MS) {
		throw InputValidationError.create(
			'audio',
			`Audio duration must be between ${SOUNDBOARD_MIN_DURATION_MS / 1000} and ${SOUNDBOARD_MAX_DURATION_MS / 1000} seconds.`,
		);
	}
	const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32);
	return {bytes, base64, extension, contentType: SOUNDBOARD_EXT_TO_MIME[extension], durationMs, hash};
}
