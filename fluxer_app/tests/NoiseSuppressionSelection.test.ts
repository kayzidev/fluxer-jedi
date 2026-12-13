// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import availability from '@app/features/voice/utils/noise_suppression/NoiseSuppressionAvailability';
import {selectUsableNoiseSuppressionBackend} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionBackends';
import {resolveNoiseSuppressionBackend} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionSelection';

test('default to DeepFilter on compatible clients and preserve custom choices', (t) => {
	const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioWorkletNode');
	t.after(() => {
		if (original) Object.defineProperty(globalThis, 'AudioWorkletNode', original);
		else Reflect.deleteProperty(globalThis, 'AudioWorkletNode');
	});
	Object.defineProperty(globalThis, 'AudioWorkletNode', {configurable: true, value: class {}});
	for (const preference of [null, undefined, 'invalid']) {
		assert.equal(resolveNoiseSuppressionBackend(preference), 'deep_filter');
	}
	for (const preference of ['none', 'standard', 'rnnoise', 'gtcrn']) {
		assert.equal(resolveNoiseSuppressionBackend(preference), preference);
	}
});

test('fall back to RNNoise without SIMD and to browser suppression without AudioWorklet', () => {
	const capabilities = {sampleRate: 48000, wasmSimd: true, audioWorklet: true};
	assert.equal(selectUsableNoiseSuppressionBackend('deep_filter', {...capabilities, wasmSimd: false}), 'rnnoise');
	assert.equal(selectUsableNoiseSuppressionBackend('gtcrn', {...capabilities, wasmSimd: false}), 'rnnoise');
	assert.equal(selectUsableNoiseSuppressionBackend('deep_filter', {...capabilities, audioWorklet: false}), 'standard');
});

test('relay DeepFilter with RNNoise while its model loads or after a failure', (t) => {
	t.after(() => {
		availability.inputContextRate = null;
		availability.setDeepFilterAssetState('idle');
		availability.clearBackendFailure('deep_filter');
	});
	availability.setInputContextRate(48000);
	availability.setDeepFilterAssetState('loading');
	assert.equal(availability.resolveEffectiveBackend('deep_filter'), 'rnnoise');
	availability.setDeepFilterAssetState('ready');
	assert.equal(availability.resolveEffectiveBackend('deep_filter'), 'deep_filter');
	availability.markBackendFailed('deep_filter', 'runtime', 0);
	assert.equal(availability.resolveEffectiveBackend('deep_filter'), 'rnnoise');
});

test('use browser suppression when RNNoise cannot relay (44.1 kHz)', (t) => {
	t.after(() => {
		availability.inputContextRate = null;
		availability.clearBackendFailure('gtcrn');
		availability.clearBackendFailure('rnnoise');
	});
	availability.setInputContextRate(44100);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'standard');
	availability.setInputContextRate(48000);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'gtcrn');
	availability.markBackendFailed('gtcrn', 'runtime', 0);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'rnnoise');
	availability.markBackendFailed('rnnoise', 'runtime', 0);
	assert.equal(availability.resolveEffectiveBackend('gtcrn'), 'standard');
});
