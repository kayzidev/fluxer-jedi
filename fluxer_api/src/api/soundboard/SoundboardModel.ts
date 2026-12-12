// SPDX-License-Identifier: AGPL-3.0-or-later

import type {GuildID, UserID} from '@app/api/BrandedTypes';
import type {SoundboardSoundID} from '@app/api/soundboard/SoundboardIds';
import type {GuildSoundboardSoundRow} from '@app/api/soundboard/SoundboardTable';

export class GuildSoundboardSound {
	readonly guildId: GuildID;
	readonly soundId: SoundboardSoundID;
	readonly name: string;
	readonly emoji: string | null;
	readonly volume: number;
	readonly hash: string;
	readonly extension: string;
	readonly contentType: string;
	readonly durationMs: number;
	readonly sizeBytes: number;
	readonly creatorId: UserID;
	readonly createdAt: Date;
	readonly version: number;

	constructor(row: GuildSoundboardSoundRow) {
		this.guildId = row.guild_id;
		this.soundId = row.sound_id;
		this.name = row.name;
		this.emoji = row.emoji ?? null;
		this.volume = row.volume;
		this.hash = row.hash;
		this.extension = row.extension;
		this.contentType = row.content_type;
		this.durationMs = row.duration_ms;
		this.sizeBytes = row.size_bytes;
		this.creatorId = row.creator_id;
		this.createdAt = row.created_at;
		this.version = row.version;
	}

	toRow(): GuildSoundboardSoundRow {
		return {
			guild_id: this.guildId,
			sound_id: this.soundId,
			name: this.name,
			emoji: this.emoji,
			volume: this.volume,
			hash: this.hash,
			extension: this.extension,
			content_type: this.contentType,
			duration_ms: this.durationMs,
			size_bytes: this.sizeBytes,
			creator_id: this.creatorId,
			created_at: this.createdAt,
			version: this.version,
		};
	}
}
