// SPDX-License-Identifier: AGPL-3.0-or-later

import type {GuildID, UserID} from '@app/api/BrandedTypes';
import {defineTable} from '@app/api/database/CassandraTableDsl';
import type {SoundboardSoundID} from '@app/api/soundboard/SoundboardIds';

export interface GuildSoundboardSoundRow {
	guild_id: GuildID;
	sound_id: SoundboardSoundID;
	name: string;
	emoji: string | null;
	volume: number;
	hash: string;
	extension: string;
	content_type: string;
	duration_ms: number;
	size_bytes: number;
	creator_id: UserID;
	created_at: Date;
	version: number;
}

export const GUILD_SOUNDBOARD_SOUND_COLUMNS = [
	'guild_id',
	'sound_id',
	'name',
	'emoji',
	'volume',
	'hash',
	'extension',
	'content_type',
	'duration_ms',
	'size_bytes',
	'creator_id',
	'created_at',
	'version',
] as const satisfies ReadonlyArray<keyof GuildSoundboardSoundRow>;

export const GuildSoundboardSounds = defineTable<GuildSoundboardSoundRow, 'guild_id' | 'sound_id'>({
	name: 'guild_soundboard_sounds',
	columns: GUILD_SOUNDBOARD_SOUND_COLUMNS,
	primaryKey: ['guild_id', 'sound_id'],
});
