// SPDX-License-Identifier: AGPL-3.0-or-later

import type {ChannelID, GuildID, UserID} from '@app/api/BrandedTypes';
import {createChannelID, createGuildID, createUserID} from '@app/api/BrandedTypes';
import {createSoundboardSoundID} from '@app/api/soundboard/SoundboardIds';
import {GuildSoundboardSound} from '@app/api/soundboard/SoundboardModel';
import {SoundboardService} from '@app/api/soundboard/SoundboardService';
import {Permissions} from '@fluxer/constants/src/ChannelConstants';
import {describe, expect, it, vi} from 'vitest';

const guildId = createGuildID(10n) as GuildID;
const channelId = createChannelID(20n) as ChannelID;
const userId = createUserID(1n) as UserID;
const otherUserId = createUserID(2n) as UserID;
const soundId = createSoundboardSoundID(99n);

function makeSound(): GuildSoundboardSound {
	return new GuildSoundboardSound({
		guild_id: guildId,
		sound_id: soundId,
		name: 'airhorn',
		emoji: null,
		volume: 80,
		hash: 'abc',
		extension: 'mp3',
		content_type: 'audio/mpeg',
		duration_ms: 1000,
		size_bytes: 100,
		creator_id: otherUserId,
		created_at: new Date(0),
		version: 1,
	});
}

function setup(options: {granted: bigint; inVoice: boolean}) {
	const dispatchPresence = vi.fn(async () => {});
	const gateway = {
		getGuildData: vi.fn(async () => ({features: []})),
		checkPermission: vi.fn(async ({permission}: {permission: bigint}) => (options.granted & permission) === permission),
		getVoiceStatesForChannel: vi.fn(async () => ({
			voiceStates: [...(options.inVoice ? [{userId: userId.toString()}] : []), {userId: otherUserId.toString()}],
		})),
		dispatchPresence,
	};
	const repository = {
		getSound: vi.fn(async () => makeSound()),
		listSounds: vi.fn(async () => [makeSound()]),
		upsertSound: vi.fn(),
		deleteSound: vi.fn(),
	};
	const channels = {channelData: {findUnique: vi.fn(async () => ({id: channelId, guildId}))}};
	const service = new SoundboardService(
		repository as never,
		{deleteObject: vi.fn(async () => {})} as never,
		{} as never,
		gateway as never,
		channels as never,
	);
	return {service, dispatchPresence, repository};
}

describe('SoundboardService.play', () => {
	it('fans the sound out to everyone in the channel, sender included', async () => {
		const {service, dispatchPresence} = setup({granted: Permissions.CONNECT | Permissions.SPEAK, inVoice: true});
		await service.play({userId, channelId, soundId});
		expect(dispatchPresence).toHaveBeenCalledTimes(2);
	});

	it('refuses callers without SPEAK', async () => {
		const {service, dispatchPresence} = setup({granted: Permissions.CONNECT, inVoice: true});
		await expect(service.play({userId, channelId, soundId})).rejects.toBeTruthy();
		expect(dispatchPresence).not.toHaveBeenCalled();
	});

	it('refuses callers who are not connected to the channel', async () => {
		const {service, dispatchPresence} = setup({granted: Permissions.CONNECT | Permissions.SPEAK, inVoice: false});
		await expect(service.play({userId, channelId, soundId})).rejects.toBeTruthy();
		expect(dispatchPresence).not.toHaveBeenCalled();
	});
});

describe('SoundboardService.delete', () => {
	it("requires MANAGE_EXPRESSIONS to delete someone else's sound", async () => {
		const denied = setup({granted: Permissions.CREATE_EXPRESSIONS, inVoice: true});
		await expect(denied.service.delete({userId, guildId, soundId})).rejects.toBeTruthy();
		expect(denied.repository.deleteSound).not.toHaveBeenCalled();
		const allowed = setup({granted: Permissions.MANAGE_EXPRESSIONS, inVoice: true});
		await allowed.service.delete({userId, guildId, soundId});
		expect(allowed.repository.deleteSound).toHaveBeenCalled();
	});
});
