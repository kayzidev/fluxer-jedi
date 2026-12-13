// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isDiscordSso} from '@app/features/auth/flow/DiscordSso';
import {DISCORD_SSO_TRAIT} from '@fluxer/constants/src/SsoConstants';

test('only promote Discord for the enabled Discord provider', () => {
	assert.equal(isDiscordSso(null), false);
	assert.equal(isDiscordSso({enabled: false, provider_trait: DISCORD_SSO_TRAIT}), false);
	assert.equal(isDiscordSso({enabled: true, provider_trait: 'sso_provider:other'}), false);
	assert.equal(isDiscordSso({enabled: true, provider_trait: DISCORD_SSO_TRAIT}), true);
});
