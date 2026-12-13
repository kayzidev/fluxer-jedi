// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
	getLocalSpeakingThresholdRms,
	getLocalSpeakingThresholdSliderValue,
} from '@app/features/voice/engine/VoiceSpeakingThreshold';

test('map an input level back to the activity threshold slider', () => {
	for (const slider of [0, 1, 10, 25, 49, 50, 51, 75, 99, 100]) {
		const rms = getLocalSpeakingThresholdRms(slider);
		assert.ok(Math.abs(getLocalSpeakingThresholdSliderValue(rms) - slider) < 1e-9, `slider ${slider}`);
	}
});

test('clamp silent and very loud input to the slider ends', () => {
	assert.equal(getLocalSpeakingThresholdSliderValue(0), 0);
	assert.equal(getLocalSpeakingThresholdSliderValue(1e-9), 0);
	assert.equal(getLocalSpeakingThresholdSliderValue(Number.NaN), 0);
	assert.equal(getLocalSpeakingThresholdSliderValue(1), 100);
});

test('a level reaches the threshold exactly when its slider value does', () => {
	for (const slider of [5, 30, 50, 80]) {
		const threshold = getLocalSpeakingThresholdRms(slider);
		assert.ok(getLocalSpeakingThresholdSliderValue(threshold * 1.01) >= slider);
		assert.ok(getLocalSpeakingThresholdSliderValue(threshold * 0.99) < slider);
	}
});
