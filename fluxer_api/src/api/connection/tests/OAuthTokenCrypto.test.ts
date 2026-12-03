// SPDX-License-Identifier: AGPL-3.0-or-later

import {openOAuthTokenSet, type StoredOAuthTokenSet, sealOAuthTokenSet} from '@app/api/connection/OAuthTokenCrypto';
import {describe, expect, it} from 'vitest';

describe('OAuthTokenCrypto', () => {
	const sample: StoredOAuthTokenSet = {
		access_token: 'access-token-123',
		refresh_token: 'refresh-token-456',
		expires_at: 1_900_000_000_000,
		scope: 'user-read-private user-read-currently-playing',
	};

	it('seals and opens an OAuth token set roundtrip', () => {
		const sealed = sealOAuthTokenSet(sample);
		expect(sealed).not.toContain('access-token-123');
		expect(sealed).not.toContain('refresh-token-456');
		expect(openOAuthTokenSet(sealed)).toEqual(sample);
	});

	it('produces distinct ciphertexts for identical plaintexts', () => {
		const first = sealOAuthTokenSet(sample);
		const second = sealOAuthTokenSet(sample);
		expect(first).not.toBe(second);
		expect(openOAuthTokenSet(first)).toEqual(sample);
		expect(openOAuthTokenSet(second)).toEqual(sample);
	});

	it('returns null on tampered or malformed ciphertext', () => {
		const sealed = sealOAuthTokenSet(sample);
		const flippedChar = sealed[0] === 'A' ? 'B' : 'A';
		const tampered = `${flippedChar}${sealed.slice(1)}`;
		expect(openOAuthTokenSet(tampered)).toBeNull();
		expect(openOAuthTokenSet('')).toBeNull();
		expect(openOAuthTokenSet('not-valid-base64!!!')).toBeNull();
		expect(openOAuthTokenSet('short')).toBeNull();
	});
});
