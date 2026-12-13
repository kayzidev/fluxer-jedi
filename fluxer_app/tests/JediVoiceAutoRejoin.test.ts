// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
	JediVoiceAutoRejoin,
	type JediVoiceRejoinTarget,
	type JediVoiceSnapshot,
} from '@app/features/voice/jedi/JediVoiceAutoRejoin';

const DISCONNECTED: JediVoiceSnapshot = {
	connected: false,
	connecting: false,
	guildId: null,
	channelId: null,
	connectionId: null,
};

function inVoice(channelId: string, connectionId: string): JediVoiceSnapshot {
	return {connected: true, connecting: false, guildId: 'guild', channelId, connectionId};
}

function harness() {
	const state = {
		now: 0,
		ready: true,
		voice: inVoice('general', 'conn-1'),
		userId: 'me' as string | null,
		userLeftAt: null as number | null,
		available: true,
		rejoins: [] as Array<JediVoiceRejoinTarget>,
		rejoinResult: () => Promise.resolve(),
	};
	const policy = new JediVoiceAutoRejoin({
		now: () => state.now,
		isGatewayReady: () => state.ready,
		getVoice: () => state.voice,
		getUserId: () => state.userId,
		getSelfVideo: () => false,
		getUserLeftAt: () => state.userLeftAt,
		canRejoin: () => state.available,
		rejoin: (target) => {
			state.rejoins.push(target);
			return state.rejoinResult();
		},
	});
	const step = async (ms = 500) => {
		state.now += ms;
		policy.tick();
		await new Promise((resolve) => setImmediate(resolve));
	};
	return {state, policy, step};
}

test('rejoins the same channel once the instance is back after a deploy', async () => {
	const {state, policy, step} = harness();
	await step();
	state.ready = false;
	state.voice = DISCONNECTED;
	await step();
	assert.equal(policy.pendingChannelId, 'general');
	await step(5_000);
	assert.equal(state.rejoins.length, 0, 'no rejoin while the gateway is down');
	state.ready = true;
	await step();
	assert.equal(state.rejoins.length, 1);
	assert.equal(state.rejoins[0].channelId, 'general');
	state.voice = inVoice('general', 'conn-2');
	await step();
	assert.equal(policy.pendingChannelId, null);
});

test('still rejoins when the voice room dies a few seconds before the gateway', async () => {
	const {state, policy, step} = harness();
	await step();
	state.voice = DISCONNECTED;
	await step(3_000);
	state.ready = false;
	await step();
	assert.equal(policy.pendingChannelId, 'general');
});

test('does not capture a call that is not active while the gateway still shows the stale room', async () => {
	const {state, policy, step} = harness();
	await step();
	state.ready = false;
	await step();
	assert.equal(policy.pendingChannelId, 'general');
	await step();
	assert.equal(policy.pendingChannelId, 'general', 'the stale room is not mistaken for a successful rejoin');
});

test('retries with backoff until the voice server accepts the connection', async () => {
	const {state, step} = harness();
	await step();
	state.ready = false;
	state.voice = DISCONNECTED;
	await step();
	state.ready = true;
	state.rejoinResult = () => Promise.reject(new Error('livekit not ready'));
	await step();
	assert.equal(state.rejoins.length, 1);
	await step(500);
	assert.equal(state.rejoins.length, 1, 'waits before retrying');
	await step(2_000);
	assert.equal(state.rejoins.length, 2);
});

test('waits until the channel is known again before rejoining', async () => {
	const {state, step} = harness();
	await step();
	state.ready = false;
	state.voice = DISCONNECTED;
	await step();
	state.ready = true;
	state.available = false;
	await step();
	assert.equal(state.rejoins.length, 0);
	state.available = true;
	await step();
	assert.equal(state.rejoins.length, 1);
});

test('never pulls someone back into a call they left themselves', async () => {
	const {state, policy, step} = harness();
	await step();
	state.ready = false;
	await step();
	state.userLeftAt = state.now;
	state.voice = DISCONNECTED;
	await step();
	assert.equal(policy.pendingChannelId, null);
	state.ready = true;
	await step();
	assert.equal(state.rejoins.length, 0);
});

test('ignores a gateway drop long after the user left voice', async () => {
	const {state, policy, step} = harness();
	await step();
	state.voice = DISCONNECTED;
	await step(60_000);
	state.ready = false;
	await step();
	assert.equal(policy.pendingChannelId, null);
});

test('gives up after the rejoin window', async () => {
	const {state, policy, step} = harness();
	await step();
	state.ready = false;
	state.voice = DISCONNECTED;
	await step();
	await step(6 * 60_000);
	assert.equal(policy.pendingChannelId, null);
	state.ready = true;
	await step();
	assert.equal(state.rejoins.length, 0);
});

test('drops the rejoin when the user joins another channel meanwhile', async () => {
	const {state, policy, step} = harness();
	await step();
	state.ready = false;
	state.voice = DISCONNECTED;
	await step();
	state.ready = true;
	state.voice = inVoice('gaming', 'conn-3');
	await step();
	assert.equal(policy.pendingChannelId, null);
	assert.equal(state.rejoins.length, 0);
});
