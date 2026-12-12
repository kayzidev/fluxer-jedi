// SPDX-License-Identifier: AGPL-3.0-or-later

import {http} from '@app/features/platform/transport/RestTransport';
import type {SoundboardSoundResponse} from '@fluxer/schema/src/domains/guild/SoundboardSchemas';

export async function listGuildSoundboardSounds(guildId: string): Promise<ReadonlyArray<SoundboardSoundResponse>> {
	const response = await http.get<{sounds: ReadonlyArray<SoundboardSoundResponse>}>(
		`/guilds/${guildId}/soundboard-sounds`,
	);
	return response.body.sounds;
}

export async function createGuildSoundboardSound(
	guildId: string,
	params: {name: string; audioBase64: string; emoji?: string | null; volume?: number},
): Promise<SoundboardSoundResponse> {
	const response = await http.post<SoundboardSoundResponse>(`/guilds/${guildId}/soundboard-sounds`, {
		body: {name: params.name, audio: params.audioBase64, emoji: params.emoji ?? null, volume: params.volume},
	});
	return response.body;
}

export async function deleteGuildSoundboardSound(guildId: string, soundId: string): Promise<void> {
	await http.delete(`/guilds/${guildId}/soundboard-sounds/${soundId}`);
}

export async function playSoundboardSound(channelId: string, soundId: string): Promise<void> {
	await http.post(`/voice/channels/${channelId}/soundboard`, {body: {sound_id: soundId}});
}

export async function updateGuildSoundboardSound(
	guildId: string,
	soundId: string,
	patch: {name?: string; emoji?: string | null; volume?: number},
): Promise<SoundboardSoundResponse> {
	const response = await http.patch<SoundboardSoundResponse>(`/guilds/${guildId}/soundboard-sounds/${soundId}`, {
		body: patch,
	});
	return response.body;
}
