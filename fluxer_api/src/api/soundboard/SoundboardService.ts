// SPDX-License-Identifier: AGPL-3.0-or-later

import {type ChannelID, createUserID, type GuildID, type UserID} from '@app/api/BrandedTypes';
import {Config} from '@app/api/Config';
import type {ChannelRepository} from '@app/api/channel/ChannelRepository';
import {contentModerationService} from '@app/api/infrastructure/ContentModerationService';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import type {IMediaService} from '@app/api/infrastructure/IMediaService';
import type {IStorageService} from '@app/api/infrastructure/IStorageService';
import {Logger} from '@app/api/Logger';
import {validateSoundboardAudio, withSoundboardUploadSlot} from '@app/api/soundboard/SoundboardAudio';
import {createSoundboardSoundID, type SoundboardSoundID} from '@app/api/soundboard/SoundboardIds';
import {GuildSoundboardSound} from '@app/api/soundboard/SoundboardModel';
import type {SoundboardRepository} from '@app/api/soundboard/SoundboardRepository';
import {requirePermission} from '@app/api/utils/PermissionUtils';
import {Permissions} from '@fluxer/constants/src/ChannelConstants';
import {
	SOUNDBOARD_MAX_SOUNDS_PER_GUILD,
	SOUNDBOARD_NAME_MAX_LENGTH,
	SOUNDBOARD_NAME_MIN_LENGTH,
	SOUNDBOARD_VOLUME_DEFAULT_PERCENT,
} from '@fluxer/constants/src/SoundboardConstants';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';
import {MissingAccessError} from '@fluxer/errors/src/domains/core/MissingAccessError';
import {generateSnowflake} from '@fluxer/snowflake/src/Snowflake';

/**
 * Soundboard clips reuse the media proxy's existing `entrance-sounds/<id>/<file>` route (which is already
 * whitelisted and served with the right audio headers) with the guild id as the owner segment. Snowflake
 * ids are globally unique, so a guild key can never collide with a user key. This keeps the fork free of
 * any change to the Rust media proxy, which minimises upstream merge conflicts.
 */
const STORAGE_PREFIX = 'entrance-sounds';

function soundboardStorageKey(guildId: GuildID, hash: string, extension: string): string {
	return `${STORAGE_PREFIX}/${guildId}/${hash}.${extension}`;
}

export function soundboardCdnUrl(sound: GuildSoundboardSound): string {
	return `${Config.endpoints.media}/${soundboardStorageKey(sound.guildId, sound.hash, sound.extension)}`;
}

const EMOJI_RE = /^(?:\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*){1,4}$/u;

const MODERATION_SURFACE = 'sticker' as const;

export class SoundboardService {
	constructor(
		private readonly repository: SoundboardRepository,
		private readonly storageService: IStorageService,
		private readonly mediaService: IMediaService,
		private readonly gatewayService: IGatewayService,
		private readonly channelRepository: ChannelRepository,
	) {}

	async list(params: {userId: UserID; guildId: GuildID}): Promise<Array<GuildSoundboardSound>> {
		await this.gatewayService.getGuildData({userId: params.userId, guildId: params.guildId});
		return this.repository.listSounds(params.guildId);
	}

	async create(params: {
		userId: UserID;
		guildId: GuildID;
		name: string;
		emoji?: string | null;
		volume?: number;
		audio: string;
	}): Promise<GuildSoundboardSound> {
		const {userId, guildId} = params;
		await this.gatewayService.getGuildData({userId, guildId});
		await requirePermission(this.gatewayService, {guildId, userId, permission: Permissions.CREATE_EXPRESSIONS});
		const name = this.normalizeName(params.name);
		const emoji = this.normalizeEmoji(params.emoji);
		const volume = this.normalizeVolume(params.volume);
		contentModerationService.scanText(name, {
			userId,
			guildId,
			channelId: null,
			messageId: null,
			surface: MODERATION_SURFACE,
		});
		const existing = await this.repository.listSounds(guildId);
		if (existing.length >= SOUNDBOARD_MAX_SOUNDS_PER_GUILD) {
			throw InputValidationError.create(
				'audio',
				`A guild can have at most ${SOUNDBOARD_MAX_SOUNDS_PER_GUILD} soundboard sounds.`,
			);
		}
		const audio = await withSoundboardUploadSlot(() => validateSoundboardAudio(this.mediaService, params.audio));
		const key = soundboardStorageKey(guildId, audio.hash, audio.extension);
		try {
			await this.storageService.uploadObject({
				bucket: Config.s3.buckets.cdn,
				key,
				body: new Uint8Array(audio.bytes.buffer, audio.bytes.byteOffset, audio.bytes.byteLength),
				contentType: audio.contentType,
			});
		} catch (error) {
			Logger.error({error, guildId: guildId.toString(), key}, 'Failed to upload soundboard sound');
			throw InputValidationError.create('audio', 'Failed to store the audio file.');
		}
		const sound = new GuildSoundboardSound({
			guild_id: guildId,
			sound_id: createSoundboardSoundID(generateSnowflake()),
			name,
			emoji,
			volume,
			hash: audio.hash,
			extension: audio.extension,
			content_type: audio.contentType,
			duration_ms: audio.durationMs,
			size_bytes: audio.bytes.length,
			creator_id: userId,
			created_at: new Date(),
			version: 1,
		});
		try {
			await this.repository.upsertSound(sound);
		} catch (error) {
			if (!existing.some((s) => s.hash === audio.hash && s.extension === audio.extension)) {
				await this.storageService.deleteObject(Config.s3.buckets.cdn, key).catch(() => {});
			}
			throw error;
		}
		return sound;
	}

	async update(params: {
		userId: UserID;
		guildId: GuildID;
		soundId: SoundboardSoundID;
		name?: string;
		emoji?: string | null;
		volume?: number;
	}): Promise<GuildSoundboardSound> {
		const {userId, guildId, soundId} = params;
		const sound = await this.requireSoundForModification(userId, guildId, soundId);
		const name = params.name === undefined ? sound.name : this.normalizeName(params.name);
		if (params.name !== undefined) {
			contentModerationService.scanText(name, {
				userId,
				guildId,
				channelId: null,
				messageId: null,
				surface: MODERATION_SURFACE,
			});
		}
		const emoji = params.emoji === undefined ? sound.emoji : this.normalizeEmoji(params.emoji);
		const volume = params.volume === undefined ? sound.volume : this.normalizeVolume(params.volume);
		const next = new GuildSoundboardSound({...sound.toRow(), name, emoji, volume, version: sound.version + 1});
		await this.repository.upsertSound(next);
		return next;
	}

	async delete(params: {userId: UserID; guildId: GuildID; soundId: SoundboardSoundID}): Promise<void> {
		const {userId, guildId, soundId} = params;
		const sound = await this.requireSoundForModification(userId, guildId, soundId);
		await this.repository.deleteSound(guildId, soundId);
		const remaining = await this.repository.listSounds(guildId);
		if (remaining.some((s) => s.hash === sound.hash && s.extension === sound.extension)) return;
		const key = soundboardStorageKey(guildId, sound.hash, sound.extension);
		await this.storageService.deleteObject(Config.s3.buckets.cdn, key).catch((error) => {
			Logger.error({error, guildId: guildId.toString(), key}, 'Failed to delete soundboard sound from storage');
		});
	}

	/**
	 * Plays a sound in a guild voice channel. Authorised server-side: the caller must be connected to that
	 * very channel and hold CONNECT + SPEAK there (channel overwrites included).
	 */
	async play(params: {userId: UserID; channelId: ChannelID; soundId: SoundboardSoundID}): Promise<void> {
		const {userId, soundId} = params;
		const channel = await this.channelRepository.channelData.findUnique(params.channelId);
		const guildId = channel?.guildId;
		if (!channel || !guildId) {
			throw new MissingAccessError();
		}
		const [{voiceStates}] = await Promise.all([
			this.gatewayService.getVoiceStatesForChannel({guildId, channelId: channel.id}),
			requirePermission(this.gatewayService, {guildId, userId, permission: Permissions.CONNECT, channelId: channel.id}),
			requirePermission(this.gatewayService, {guildId, userId, permission: Permissions.SPEAK, channelId: channel.id}),
		]);
		const callerId = userId.toString();
		if (!voiceStates.some((state) => state.userId === callerId)) {
			throw InputValidationError.create('channel_id', 'You must be connected to this voice channel.');
		}
		const sound = await this.repository.getSound(guildId, soundId);
		if (!sound) {
			throw InputValidationError.create('sound_id', 'Unknown soundboard sound.');
		}
		const eventData = {
			user_id: callerId,
			channel_id: channel.id.toString(),
			guild_id: guildId.toString(),
			sound_id: sound.soundId.toString(),
			name: sound.name,
			emoji: sound.emoji,
			volume: sound.volume,
			hash: sound.hash,
			url: soundboardCdnUrl(sound),
			duration_ms: sound.durationMs,
			content_type: sound.contentType,
		};
		const delivered = new Set<string>();
		for (const state of voiceStates) {
			if (delivered.has(state.userId)) continue;
			delivered.add(state.userId);
			try {
				await this.gatewayService.dispatchPresence({
					userId: createUserID(BigInt(state.userId)),
					event: 'SOUNDBOARD_SOUND_PLAY',
					data: eventData,
				});
			} catch (error) {
				Logger.warn({error, recipient: state.userId}, 'Failed to dispatch SOUNDBOARD_SOUND_PLAY');
			}
		}
	}

	private async requireSoundForModification(
		userId: UserID,
		guildId: GuildID,
		soundId: SoundboardSoundID,
	): Promise<GuildSoundboardSound> {
		await this.gatewayService.getGuildData({userId, guildId});
		const sound = await this.repository.getSound(guildId, soundId);
		if (!sound) {
			throw InputValidationError.create('sound_id', 'Unknown soundboard sound.');
		}
		await requirePermission(this.gatewayService, {
			guildId,
			userId,
			permission: sound.creatorId === userId ? Permissions.CREATE_EXPRESSIONS : Permissions.MANAGE_EXPRESSIONS,
		});
		return sound;
	}

	private normalizeName(raw: string): string {
		const name = raw.trim();
		if (name.length < SOUNDBOARD_NAME_MIN_LENGTH || name.length > SOUNDBOARD_NAME_MAX_LENGTH) {
			throw InputValidationError.create(
				'name',
				`Name must be between ${SOUNDBOARD_NAME_MIN_LENGTH} and ${SOUNDBOARD_NAME_MAX_LENGTH} characters.`,
			);
		}
		return name;
	}

	private normalizeEmoji(raw: string | null | undefined): string | null {
		if (raw == null) return null;
		const emoji = raw.trim();
		if (emoji.length === 0) return null;
		if (!EMOJI_RE.test(emoji)) {
			throw InputValidationError.create('emoji', 'Emoji must be a unicode emoji.');
		}
		return emoji;
	}

	private normalizeVolume(raw: number | undefined): number {
		return raw ?? SOUNDBOARD_VOLUME_DEFAULT_PERCENT;
	}
}
