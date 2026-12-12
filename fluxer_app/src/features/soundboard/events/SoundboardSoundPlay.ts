// SPDX-License-Identifier: AGPL-3.0-or-later

import type {GatewayHandlerContext} from '@app/features/gateway/events/EventRouter';
import SoundboardListenerPrefs from '@app/features/soundboard/SoundboardListenerPrefs';
import SoundboardPlaybackEngine from '@app/features/soundboard/SoundboardPlaybackEngine';
import VoiceRuntime from '@app/features/voice/engine/VoiceRuntime';

interface SoundboardSoundPlayPayload {
	user_id: string;
	channel_id: string;
	guild_id: string;
	sound_id: string;
	hash: string;
	url: string;
	volume: number;
	duration_ms: number;
}

export function handleSoundboardSoundPlay(data: SoundboardSoundPlayPayload, _context: GatewayHandlerContext): void {
	if (!VoiceRuntime.connected || VoiceRuntime.channelId !== data.channel_id) return;
	if (SoundboardListenerPrefs.isMuted(data.user_id)) return;
	void SoundboardPlaybackEngine.play({hash: data.hash, url: data.url, volumePercent: data.volume});
}
