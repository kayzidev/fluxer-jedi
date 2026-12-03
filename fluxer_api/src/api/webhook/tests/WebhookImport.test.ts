// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {acceptInvite, createChannelInvite, createGuild} from '@app/api/guild/tests/GuildTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder, createBuilderWithoutAuth} from '@app/api/test/TestRequestBuilder';
import {createWebhook, deleteWebhook, sendChannelMessage} from '@app/api/webhook/tests/WebhookTestUtils';
import type {MessageResponse} from '@fluxer/schema/src/domains/message/MessageResponseSchemas';
import {beforeAll, beforeEach, describe, expect, it} from 'vitest';

describe('Historical webhook message import', () => {
	let harness: ApiTestHarness;
	beforeAll(async () => {
		harness = await createApiTestHarness();
	});
	beforeEach(async () => {
		await harness.reset();
	});

	it('imports backdated messages with exact timestamp, edited_timestamp, pin, and replies visible alongside new messages', async () => {
		const owner = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Discord Import Guild');
		const channelId = guild.system_channel_id!;
		const webhook = await createWebhook(harness, channelId, owner.token, 'Discord Migrator');

		const historicalTs = '2021-06-15T14:32:10.123Z';
		const editedTs = '2021-06-15T14:35:00.000Z';
		const first = await createBuilder<MessageResponse>(harness, owner.token)
			.post(`/webhooks/${webhook.id}/import`)
			.body({
				content: 'Premier message historique de 2021',
				username: 'AncienMembre',
				timestamp: historicalTs,
				source_id: '854354123456789012',
				edited_timestamp: editedTs,
				pinned: true,
			})
			.expect(HTTP_STATUS.OK)
			.execute();

		expect(first.content).toBe('Premier message historique de 2021');
		expect(first.author.username).toBe('AncienMembre');
		expect(first.timestamp).toBe(historicalTs);
		expect(first.edited_timestamp).toBe(editedTs);
		expect(first.pinned).toBe(true);

		const replyTs = '2021-06-15T14:36:00.456Z';
		const reply = await createBuilder<MessageResponse>(harness, owner.token)
			.post(`/webhooks/${webhook.id}/import`)
			.body({
				content: 'Réponse historique',
				username: 'AutreMembre',
				timestamp: replyTs,
				source_id: '854355089624514560',
				message_reference: {
					message_id: first.id,
				},
			})
			.expect(HTTP_STATUS.OK)
			.execute();

		expect(reply.timestamp).toBe(replyTs);
		expect(reply.message_reference?.message_id).toBe(first.id);

		const liveMessage = await sendChannelMessage(harness, owner.token, channelId, 'Message neuf apres import');

		const history = await createBuilder<Array<MessageResponse>>(harness, owner.token)
			.get(`/channels/${channelId}/messages?limit=50`)
			.expect(HTTP_STATUS.OK)
			.execute();

		expect(history.map((msg) => msg.id)).toEqual([liveMessage.id, reply.id, first.id]);

		const pins = await createBuilder<{items: Array<{message: MessageResponse}>}>(harness, owner.token)
			.get(`/channels/${channelId}/messages/pins`)
			.expect(HTTP_STATUS.OK)
			.execute();

		expect(pins.items.map((item) => item.message.id)).toContain(first.id);

		await deleteWebhook(harness, webhook.id, owner.token);
	});

	it('rejects unauthenticated requests and regular members without MANAGE_GUILD', async () => {
		const owner = await createTestAccount(harness);
		const member = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Protected Import Guild');
		const channelId = guild.system_channel_id!;
		const invite = await createChannelInvite(harness, owner.token, channelId);
		await acceptInvite(harness, member.token, invite.code);
		const webhook = await createWebhook(harness, channelId, owner.token, 'Discord Migrator');

		await createBuilderWithoutAuth(harness)
			.post(`/webhooks/${webhook.id}/import`)
			.body({content: 'Unauthorized import', timestamp: '2022-01-01T00:00:00.000Z'})
			.expect(HTTP_STATUS.UNAUTHORIZED)
			.execute();

		await createBuilder(harness, member.token)
			.post(`/webhooks/${webhook.id}/import`)
			.body({content: 'Forbidden import', timestamp: '2022-01-01T00:00:00.000Z'})
			.expect(HTTP_STATUS.FORBIDDEN)
			.execute();

		await deleteWebhook(harness, webhook.id, owner.token);
	});

	it('rejects timestamps predating the Fluxer epoch', async () => {
		const owner = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Epoch Validation Guild');
		const channelId = guild.system_channel_id!;
		const webhook = await createWebhook(harness, channelId, owner.token, 'Discord Migrator');

		await createBuilder(harness, owner.token)
			.post(`/webhooks/${webhook.id}/import`)
			.body({content: 'Too old', timestamp: '2014-01-01T00:00:00.000Z'})
			.expect(HTTP_STATUS.BAD_REQUEST)
			.execute();

		await deleteWebhook(harness, webhook.id, owner.token);
	});
});
