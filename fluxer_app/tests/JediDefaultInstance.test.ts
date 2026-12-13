// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {describe, test} from 'node:test';
import {
	isJediDefaultInstanceInfo,
	JEDI_DEFAULT_INSTANCE_HOST,
} from '../src/features/auth/flow/instance_selector/JediDefaultInstance';

const info = (domain: string, instanceKey: string) => ({domain, instanceKey, name: null, lastUsed: 0});

describe('isJediDefaultInstanceInfo', () => {
	test('matches the default instance by domain or key', () => {
		assert.equal(isJediDefaultInstanceInfo(info(JEDI_DEFAULT_INSTANCE_HOST, 'x')), true);
		assert.equal(isJediDefaultInstanceInfo(info('other.example', `https://${JEDI_DEFAULT_INSTANCE_HOST}`)), true);
	});

	test('does not match other instances or lookalike hosts', () => {
		assert.equal(isJediDefaultInstanceInfo(info('other.example', 'other.example')), false);
		assert.equal(isJediDefaultInstanceInfo(info(`${JEDI_DEFAULT_INSTANCE_HOST}.evil.example`, 'k')), false);
	});
});
