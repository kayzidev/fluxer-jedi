// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
	DEFAULT_NOISE_SUPPRESSION_STRENGTH,
	getDeepFilterTuning,
	isNoiseSuppressionStrength,
	NOISE_SUPPRESSION_STRENGTHS,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionStrength';

test('default to the normal strength and validate stored values', () => {
	assert.equal(DEFAULT_NOISE_SUPPRESSION_STRENGTH, 'normal');
	for (const strength of NOISE_SUPPRESSION_STRENGTHS) assert.ok(isNoiseSuppressionStrength(strength));
	for (const value of [null, undefined, '', 'max', 60]) assert.equal(isNoiseSuppressionStrength(value), false);
});

test('map strengths to the DeepFilter settings measured on the bench', () => {
	assert.deepEqual(getDeepFilterTuning('light'), {attenLimDb: 30, postFilterBeta: 0});
	assert.deepEqual(getDeepFilterTuning('normal'), {attenLimDb: 60, postFilterBeta: 0});
	assert.deepEqual(getDeepFilterTuning('strong'), {attenLimDb: 100, postFilterBeta: 0.02});
	const limits = NOISE_SUPPRESSION_STRENGTHS.map((strength) => getDeepFilterTuning(strength).attenLimDb);
	assert.deepEqual(
		limits,
		[...limits].sort((a, b) => a - b),
	);
});
