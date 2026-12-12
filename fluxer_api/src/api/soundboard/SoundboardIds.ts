// SPDX-License-Identifier: AGPL-3.0-or-later

declare const soundboardSoundIdBrand: unique symbol;

export type SoundboardSoundID = bigint & {readonly [soundboardSoundIdBrand]: 'SoundboardSoundID'};

export function createSoundboardSoundID(value: bigint): SoundboardSoundID {
	return value as SoundboardSoundID;
}
