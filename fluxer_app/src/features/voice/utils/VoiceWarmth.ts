// SPDX-License-Identifier: AGPL-3.0-or-later

import type {VoiceProcessingMode} from '@app/features/voice/utils/VoiceProcessingProfile';

export function createVoiceWarmth(input: GainNode, output: AudioNode) {
	const context = input.context;
	let filters: Array<BiquadFilterNode> = [];
	input.connect(output);

	function configure(mode: VoiceProcessingMode): void {
		const enabled = mode === 'voice';
		const active = filters.length > 0;
		if (enabled === active || typeof context.createBiquadFilter !== 'function') return;
		if (!enabled) {
			dispose();
			input.connect(output);
			return;
		}

		const highpass = context.createBiquadFilter();
		highpass.type = 'highpass';
		highpass.frequency.value = 70;
		// Web Audio expresses high-pass Q in dB. Use a Butterworth response.
		highpass.Q.value = 20 * Math.log10(Math.SQRT1_2);

		const body = context.createBiquadFilter();
		body.type = 'peaking';
		body.frequency.value = 180;
		body.Q.value = 0.8;
		body.gain.value = 2;

		const presence = context.createBiquadFilter();
		presence.type = 'peaking';
		presence.frequency.value = 3500;
		presence.Q.value = 1;
		presence.gain.value = -1;

		filters = [highpass, body, presence];
		input.disconnect(output);
		input.connect(highpass).connect(body).connect(presence).connect(output);
	}

	function dispose(): void {
		input.disconnect();
		for (const filter of filters) filter.disconnect();
		filters = [];
	}

	return {configure, dispose};
}
