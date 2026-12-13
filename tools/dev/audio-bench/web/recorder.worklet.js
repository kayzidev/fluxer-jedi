// SPDX-License-Identifier: AGPL-3.0-or-later

// Envoie le signal capturé par blocs d'une seconde (48 kHz, mono, float32).
class BenchRecorder extends globalThis.AudioWorkletProcessor {
	constructor() {
		super();
		this.buffer = new Float32Array(48000);
		this.length = 0;
	}

	process(inputs) {
		const channel = inputs[0]?.[0];
		for (let i = 0; i < 128; i++) {
			this.buffer[this.length++] = channel ? channel[i] : 0;
			if (this.length === this.buffer.length) {
				this.port.postMessage(this.buffer, [this.buffer.buffer]);
				this.buffer = new Float32Array(48000);
				this.length = 0;
			}
		}
		return true;
	}
}

globalThis.registerProcessor('bench-recorder', BenchRecorder);
