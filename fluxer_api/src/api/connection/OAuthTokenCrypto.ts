// SPDX-License-Identifier: AGPL-3.0-or-later

import {createCipheriv, createDecipheriv, createHmac, randomBytes} from 'node:crypto';
import {Config} from '@app/api/Config';
import {z} from 'zod';

const KEY_DERIVATION_LABEL = 'fluxer.connection-oauth-tokens.v1';
const CIPHER = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

const StoredOAuthTokenSetSchema = z.strictObject({
	access_token: z.string().min(1),
	refresh_token: z.string().min(1).nullable(),
	expires_at: z.number().int().nonnegative(),
	scope: z.string().nullable(),
});

export type StoredOAuthTokenSet = z.infer<typeof StoredOAuthTokenSetSchema>;

function deriveKey(): Buffer {
	return createHmac('sha256', Config.auth.connectionInitiationSecret).update(KEY_DERIVATION_LABEL).digest();
}

export function sealOAuthTokenSet(tokens: StoredOAuthTokenSet): string {
	const validated = StoredOAuthTokenSetSchema.parse(tokens);
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv(CIPHER, deriveKey(), iv);
	const sealed = Buffer.concat([cipher.update(JSON.stringify(validated), 'utf8'), cipher.final()]);
	return Buffer.concat([iv, sealed, cipher.getAuthTag()]).toString('base64url');
}

export function openOAuthTokenSet(sealed: string): StoredOAuthTokenSet | null {
	const bytes = Buffer.from(sealed, 'base64url');
	if (bytes.length <= IV_BYTES + TAG_BYTES || bytes.toString('base64url') !== sealed) {
		return null;
	}
	try {
		const decipher = createDecipheriv(CIPHER, deriveKey(), bytes.subarray(0, IV_BYTES));
		decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
		const opened = Buffer.concat([
			decipher.update(bytes.subarray(IV_BYTES, bytes.length - TAG_BYTES)),
			decipher.final(),
		]);
		const parsed = StoredOAuthTokenSetSchema.safeParse(JSON.parse(opened.toString('utf8')));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}
