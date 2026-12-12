// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	SOUNDBOARD_CREATE_BODY_LIMIT_BYTES,
	validateSoundboardAudio,
	withSoundboardUploadSlot,
} from '@app/api/soundboard/SoundboardAudio';
import {SOUNDBOARD_MAX_BYTES, SOUNDBOARD_MAX_DURATION_MS} from '@fluxer/constants/src/SoundboardConstants';
import {describe, expect, it, vi} from 'vitest';

function media(durationSeconds: number | null, format = 'mp3') {
	return {
		getMetadata: vi.fn(async () => ({format, content_type: 'audio/mpeg', duration: durationSeconds ?? undefined})),
		getAudioDurationSeconds: vi.fn(async () => durationSeconds),
	} as never;
}

const b64 = (bytes: number) => Buffer.alloc(bytes, 1).toString('base64');

describe('soundboard limits', () => {
	it('allows 20 seconds and 100 MB', () => {
		expect(SOUNDBOARD_MAX_DURATION_MS).toBe(20_000);
		expect(SOUNDBOARD_MAX_BYTES).toBe(100 * 1024 * 1024);
		expect(SOUNDBOARD_CREATE_BODY_LIMIT_BYTES).toBeGreaterThan(Math.ceil((SOUNDBOARD_MAX_BYTES * 4) / 3));
	});
});

describe('validateSoundboardAudio', () => {
	it('accepts a 20 second clip', async () => {
		const result = await validateSoundboardAudio(media(20), b64(1000));
		expect(result.durationMs).toBe(20_000);
	});
	it('rejects a clip longer than 20 seconds', async () => {
		await expect(validateSoundboardAudio(media(20.5), b64(1000))).rejects.toThrow();
	});
	it('rejects a file over 100 MB before asking the media service', async () => {
		const m = media(5);
		await expect(validateSoundboardAudio(m, b64(SOUNDBOARD_MAX_BYTES + 1))).rejects.toThrow();
		expect((m as unknown as {getMetadata: ReturnType<typeof vi.fn>}).getMetadata).not.toHaveBeenCalled();
	});
	it('accepts a file of exactly 100 MB', async () => {
		const result = await validateSoundboardAudio(media(10), b64(SOUNDBOARD_MAX_BYTES));
		expect(result.bytes.length).toBe(SOUNDBOARD_MAX_BYTES);
	});
});

describe('withSoundboardUploadSlot', () => {
	it('never runs more than 2 uploads at once', async () => {
		let running = 0;
		let peak = 0;
		const task = async () => {
			running += 1;
			peak = Math.max(peak, running);
			await new Promise((r) => setTimeout(r, 5));
			running -= 1;
		};
		await Promise.all(Array.from({length: 6}, () => withSoundboardUploadSlot(task)));
		expect(peak).toBe(2);
	});
});
