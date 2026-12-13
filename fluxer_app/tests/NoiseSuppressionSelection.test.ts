// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import availability from '@app/features/voice/utils/noise_suppression/NoiseSuppressionAvailability';
import {selectUsableNoiseSuppressionBackend} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionBackends';
import {resolveNoiseSuppressionBackend} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionSelection';

test('default to GTCRN on compatible clients and preserve custom choices', (t) => {
	const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioWorkletNode');
	t.after(() => {
		if (original) Object.defineProperty(globalThis, 'AudioWorkletNode', original);
		else Reflect.deleteProperty(globalThis, 'AudioWorkletNode');
	});
	Object.defineProperty(globalThis, 'AudioWorkletNode', {configurable: true, value: class {}});
	for (const preference of [null, undefined, 'invalid']) {
		assert.equal(resolveNoiseSuppressionBackend(preference), 'gtcrn');
	}
	for (const preference of ['none', 'standard', 'rnnoise']) {
		assert.equal(resolveNoiseSuppressionBackend(preference), preference);
	}
});

test('fall back to browser suppression without SIMD or AudioWorklet', () => {
	const capabilities = {sampleRate: 48000, wasmSimd: true, audioWorklet: true};
	assert.equal(selectUsableNoiseSuppressionBackend('gtcrn', {...capabilities, wasmSimd: false}), 'standard');
	assert.equal(selectUsableNoiseSuppressionBackend('gtcrn', {...capabilities, audioWorklet: false}), 'standard');
});

test('use browser suppression at 44.1 kHz or after a GTCRN failure', (t) => {
	t.after(() => {
		availability.inputContextRate = null;
		availability.clearBackendFailure('gtcrn');
	});
	availability.setInputContextRate(44100);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'standard');
	availability.setInputContextRate(48000);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'gtcrn');
	availability.markBackendFailed('gtcrn', 'runtime', 0);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'standard');
});
