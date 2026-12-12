// SPDX-License-Identifier: AGPL-3.0-or-later

import {wrapDesktopLocalResourceURL} from '@app/features/messaging/utils/DesktopResourceUrl';
import {Logger} from '@app/features/platform/utils/AppLogger';
import StreamerMode from '@app/features/streamer_mode/state/StreamerMode';
import Sound from '@app/features/ui/state/Sound';
import {getEffectiveAudioState} from '@app/features/voice/engine/VoiceEffectiveAudioState';
import {resolveAudioContextConstructor} from '@app/features/voice/engine/VoiceSharedAudioContext';
import VoiceSettings from '@app/features/voice/state/VoiceSettings';
import {SOUNDBOARD_MAX_BYTES, SOUNDBOARD_MAX_DURATION_MS} from '@fluxer/constants/src/SoundboardConstants';

const logger = new Logger('SoundboardPlaybackEngine');
const BUFFER_CACHE_LIMIT = 24;
/** Decoded audio is uncompressed (a 20 s stereo clip is ~8 MB), so the cache is bounded by size, not just count. */
const BUFFER_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const MAX_CONCURRENT_VOICES = 4;

function decodedBytes(buffer: AudioBuffer): number {
	return buffer.length * buffer.numberOfChannels * 4;
}

export interface SoundboardPlayParams {
	hash: string;
	url: string;
	volumePercent: number;
	/** Skip the in-call deafen/streamer-mode guards, e.g. for the settings preview. */
	force?: boolean;
}

class SoundboardPlaybackEngine {
	private audioContext: AudioContext | null = null;
	private readonly bufferCache = new Map<string, AudioBuffer>();
	private readonly activeSources = new Set<AudioBufferSourceNode>();

	private ensureContext(): AudioContext | null {
		if (typeof window === 'undefined') return null;
		if (this.audioContext && this.audioContext.state !== 'closed') {
			if (this.audioContext.state === 'suspended') void this.audioContext.resume().catch(() => {});
			return this.audioContext;
		}
		const Ctor = resolveAudioContextConstructor();
		if (!Ctor) return null;
		try {
			this.audioContext = new Ctor({latencyHint: 'interactive'});
			return this.audioContext;
		} catch (error) {
			logger.warn('Failed to create AudioContext', {error});
			return null;
		}
	}

	private cachedBytes(): number {
		let total = 0;
		for (const buffer of this.bufferCache.values()) total += decodedBytes(buffer);
		return total;
	}

	private async fetchAndDecode(ctx: AudioContext, url: string, hash: string): Promise<AudioBuffer | null> {
		const cached = this.bufferCache.get(hash);
		if (cached) return cached;
		try {
			const response = await fetch(wrapDesktopLocalResourceURL(url), {cache: 'force-cache'});
			if (!response.ok) return null;
			const declaredBytes = Number(response.headers.get('content-length'));
			if (Number.isFinite(declaredBytes) && declaredBytes > SOUNDBOARD_MAX_BYTES) return null;
			const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
			if (buffer.duration * 1000 > SOUNDBOARD_MAX_DURATION_MS + 500) return null;
			const bufferBytes = decodedBytes(buffer);
			if (bufferBytes > BUFFER_CACHE_MAX_BYTES) return buffer;
			this.bufferCache.set(hash, buffer);
			while (this.bufferCache.size > BUFFER_CACHE_LIMIT || this.cachedBytes() > BUFFER_CACHE_MAX_BYTES) {
				const oldest = this.bufferCache.keys().next().value;
				if (oldest === undefined) break;
				this.bufferCache.delete(oldest);
			}
			return buffer;
		} catch (error) {
			logger.warn('Soundboard fetch/decode failed', {url, error});
			return null;
		}
	}

	async play({hash, url, volumePercent, force = false}: SoundboardPlayParams): Promise<void> {
		if (!force) {
			if (getEffectiveAudioState().effectiveDeaf) return;
			if (StreamerMode.shouldDisableSounds) return;
			if (!Sound.getSoundEnabled()) return;
		}
		const ctx = this.ensureContext();
		if (!ctx) return;
		const buffer = await this.fetchAndDecode(ctx, url, hash);
		if (!buffer) return;
		if (this.activeSources.size >= MAX_CONCURRENT_VOICES) return;
		const gainValue = Math.max(
			0,
			Math.min(2, (volumePercent / 100) * (VoiceSettings.getOutputVolume() / 100) * (Sound.getMasterVolume() / 100)),
		);
		try {
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const gain = ctx.createGain();
			gain.gain.value = gainValue;
			source.connect(gain).connect(ctx.destination);
			this.activeSources.add(source);
			source.onended = () => this.activeSources.delete(source);
			source.start();
		} catch (error) {
			logger.warn('Failed to play soundboard sound', {hash, error});
		}
	}
}

export default new SoundboardPlaybackEngine();
