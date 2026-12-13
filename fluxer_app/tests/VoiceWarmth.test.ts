// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createVoiceWarmth} from '@app/features/voice/utils/VoiceWarmth';

class TestNode {
	readonly connections: Array<TestNode> = [];
	readonly context = {createBiquadFilter: () => new TestNode()};
	type = '';
	frequency = {value: 0};
	Q = {value: 0};
	gain = {value: 0};

	connect(node: TestNode): TestNode {
		this.connections.push(node);
		return node;
	}

	disconnect(node?: TestNode): void {
		if (!node) this.connections.length = 0;
		else this.connections.splice(this.connections.indexOf(node), 1);
	}

	next(): TestNode {
		assert.equal(this.connections.length, 1);
		return this.connections[0];
	}
}

test('voice EQ has a single path and bypasses custom and studio modes', () => {
	const input = new TestNode();
	const output = new TestNode();
	const eq = createVoiceWarmth(input as unknown as GainNode, output as unknown as AudioNode);
	eq.configure('voice');
	const lowCut = input.next();
	eq.configure('voice');
	assert.equal(input.next(), lowCut);
	const body = lowCut.next();
	const presence = body.next();
	assert.equal(presence.next(), output);
	assert.deepEqual([lowCut.type, lowCut.frequency.value], ['highpass', 70]);
	assert.ok(Math.abs(lowCut.Q.value + 3.01) < 0.01);
	assert.deepEqual([body.type, body.frequency.value, body.Q.value, body.gain.value], ['peaking', 180, 0.8, 2]);
	assert.deepEqual(
		[presence.type, presence.frequency.value, presence.Q.value, presence.gain.value],
		['peaking', 3500, 1, -1],
	);
	eq.configure('custom');
	assert.equal(input.next(), output);
	for (const filter of [lowCut, body, presence]) assert.equal(filter.connections.length, 0);
	eq.configure('voice');
	eq.configure('studio');
	assert.equal(input.next(), output);
	eq.dispose();
	assert.equal(input.connections.length, 0);
});

test('keep the microphone connected when biquads are unavailable', () => {
	const input = new TestNode();
	Reflect.deleteProperty(input.context, 'createBiquadFilter');
	const output = new TestNode();
	const eq = createVoiceWarmth(input as unknown as GainNode, output as unknown as AudioNode);
	eq.configure('voice');
	assert.equal(input.next(), output);
});
