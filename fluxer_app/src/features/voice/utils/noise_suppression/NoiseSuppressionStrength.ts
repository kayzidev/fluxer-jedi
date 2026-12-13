// SPDX-License-Identifier: AGPL-3.0-or-later

export const NOISE_SUPPRESSION_STRENGTHS = ['light', 'normal', 'strong'] as const;

export type NoiseSuppressionStrength = (typeof NOISE_SUPPRESSION_STRENGTHS)[number];

export const DEFAULT_NOISE_SUPPRESSION_STRENGTH: NoiseSuppressionStrength = 'normal';

interface DeepFilterTuning {
	attenLimDb: number;
	postFilterBeta: number;
}

// Mesuré avec tools/dev/audio-bench : 60 dB garde la meilleure qualité perçue tout en coupant ~20 dB de bruit de plus
// que GTCRN ; 100 dB + post-filtre rend les pauses quasi muettes au prix d'un peu de qualité de voix.
const DEEP_FILTER_TUNINGS: Readonly<Record<NoiseSuppressionStrength, DeepFilterTuning>> = {
	light: {attenLimDb: 30, postFilterBeta: 0},
	normal: {attenLimDb: 60, postFilterBeta: 0},
	strong: {attenLimDb: 100, postFilterBeta: 0.02},
};

export function isNoiseSuppressionStrength(value: unknown): value is NoiseSuppressionStrength {
	return typeof value === 'string' && (NOISE_SUPPRESSION_STRENGTHS as ReadonlyArray<string>).includes(value);
}

export function getDeepFilterTuning(strength: NoiseSuppressionStrength): DeepFilterTuning {
	return DEEP_FILTER_TUNINGS[strength];
}
