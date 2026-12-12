// SPDX-License-Identifier: AGPL-3.0-or-later

import {isBackdatedWebhookImport} from '@app/api/channel/repositories/message/MessageDataRepository';
import {createSnowflake} from '@fluxer/snowflake/src/Snowflake';
import {describe, expect, it} from 'vitest';

const webhookCreatedAt = Date.UTC(2026, 11, 1);
const webhookId = createSnowflake({timestamp: webhookCreatedAt, workerId: 1, sequence: 0});

describe('isBackdatedWebhookImport', () => {
	it('accepts messages imported with a timestamp older than their webhook', () => {
		const messageId = createSnowflake({timestamp: Date.UTC(2021, 4, 12), workerId: 7, sequence: 42});
		expect(isBackdatedWebhookImport(messageId, webhookId)).toBe(true);
	});

	it('rejects messages posted live through the webhook', () => {
		const liveMessageId = createSnowflake({timestamp: webhookCreatedAt + 60_000, workerId: 1, sequence: 0});
		expect(isBackdatedWebhookImport(liveMessageId, webhookId)).toBe(false);
	});

	it('rejects messages sent in the same millisecond the webhook was created', () => {
		const sameInstantId = createSnowflake({timestamp: webhookCreatedAt, workerId: 3, sequence: 9});
		expect(isBackdatedWebhookImport(sameInstantId, webhookId)).toBe(false);
	});
});
