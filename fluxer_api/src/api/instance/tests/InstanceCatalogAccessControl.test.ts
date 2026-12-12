// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount, type TestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {APIErrorCodes} from '@fluxer/constants/src/ApiErrorCodes';
import {UserFlags} from '@fluxer/constants/src/UserConstants';
import type {AvatarDecorationCatalog} from '@fluxer/schema/src/domains/instance/AvatarDecorationSchemas';
import type {
	NameplateCatalogResponse,
	NameplateDefinitionResponse,
} from '@fluxer/schema/src/domains/instance/NameplateSchemas';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

const DECORATION_ID = '0123456789abcdef0123456789abcdef';

async function makeStaff(harness: ApiTestHarness, account: TestAccount): Promise<void> {
	await createBuilder(harness, '')
		.patch(`/test/users/${account.userId}/flags`)
		.body({flags: UserFlags.STAFF.toString()})
		.expect(HTTP_STATUS.OK)
		.execute();
}

async function createNameplate(
	harness: ApiTestHarness,
	token: string,
	name = 'Mon style',
): Promise<NameplateDefinitionResponse> {
	return createBuilder<NameplateDefinitionResponse>(harness, token)
		.post('/instance/nameplates')
		.body({name, kind: 'css', colors: ['#0f172a', '#38bdf8']})
		.expect(HTTP_STATUS.CREATED)
		.execute();
}

async function listNameplateIds(harness: ApiTestHarness): Promise<Array<string>> {
	const catalog = await createBuilder<NameplateCatalogResponse>(harness, '')
		.get('/instance/nameplates')
		.expect(HTTP_STATUS.OK)
		.execute();
	return catalog.nameplates.map((item) => item.id);
}

describe('Instance catalog access control', () => {
	let harness: ApiTestHarness;

	beforeAll(async () => {
		harness = await createApiTestHarness();
	});

	beforeEach(async () => {
		await harness.reset();
	});

	afterAll(async () => {
		await harness?.shutdown();
	});

	describe('avatar decorations catalog', () => {
		const payload = {items: [{id: DECORATION_ID, name: 'Halo', category: 'Test', animated: false}]};

		it('rejects catalog replacement from a regular user', async () => {
			const user = await createTestAccount(harness);
			await createBuilder(harness, user.token)
				.put('/instance/avatar-decorations')
				.body(payload)
				.expect(HTTP_STATUS.FORBIDDEN, APIErrorCodes.MISSING_ACCESS)
				.execute();
			const catalog = await createBuilder<AvatarDecorationCatalog>(harness, '')
				.get('/instance/avatar-decorations')
				.expect(HTTP_STATUS.OK)
				.execute();
			expect(catalog.items).toHaveLength(0);
		});

		it('rejects anonymous catalog replacement', async () => {
			await createBuilder(harness, '')
				.put('/instance/avatar-decorations')
				.body(payload)
				.expect(HTTP_STATUS.UNAUTHORIZED)
				.execute();
		});

		it('lets instance staff replace the catalog', async () => {
			const staff = await createTestAccount(harness);
			await makeStaff(harness, staff);
			const catalog = await createBuilder<AvatarDecorationCatalog>(harness, staff.token)
				.put('/instance/avatar-decorations')
				.body(payload)
				.expect(HTTP_STATUS.OK)
				.execute();
			expect(catalog.items.map((item) => item.id)).toEqual([DECORATION_ID]);
		});

		it('rejects the elwey import from a regular user', async () => {
			const user = await createTestAccount(harness);
			await createBuilder(harness, user.token)
				.post('/instance/avatar-decorations/import/elwey')
				.body({})
				.expect(HTTP_STATUS.FORBIDDEN, APIErrorCodes.MISSING_ACCESS)
				.execute();
		});
	});

	describe('nameplates catalog', () => {
		it('rejects the elwey import from a regular user', async () => {
			const user = await createTestAccount(harness);
			await createBuilder(harness, user.token)
				.post('/instance/nameplates/import/elwey')
				.body({})
				.expect(HTTP_STATUS.FORBIDDEN, APIErrorCodes.MISSING_ACCESS)
				.execute();
		});

		it('records the creator of a custom nameplate', async () => {
			const user = await createTestAccount(harness);
			const created = await createNameplate(harness, user.token);
			expect(created.created_by).toBe(user.userId);
		});

		it('lets the creator update and delete their own nameplate', async () => {
			const owner = await createTestAccount(harness);
			const created = await createNameplate(harness, owner.token);
			const updated = await createBuilder<NameplateDefinitionResponse>(harness, owner.token)
				.patch(`/instance/nameplates/${encodeURIComponent(created.id)}`)
				.body({name: 'Renommé'})
				.expect(HTTP_STATUS.OK)
				.execute();
			expect(updated.name).toBe('Renommé');
			expect(updated.created_by).toBe(owner.userId);
			await createBuilder(harness, owner.token)
				.delete(`/instance/nameplates/${encodeURIComponent(created.id)}`)
				.expect(HTTP_STATUS.NO_CONTENT)
				.execute();
			expect(await listNameplateIds(harness)).not.toContain(created.id);
		});

		it("rejects updates and deletes of another user's nameplate", async () => {
			const owner = await createTestAccount(harness);
			const intruder = await createTestAccount(harness);
			const created = await createNameplate(harness, owner.token);
			await createBuilder(harness, intruder.token)
				.patch(`/instance/nameplates/${encodeURIComponent(created.id)}`)
				.body({name: 'Pwned'})
				.expect(HTTP_STATUS.FORBIDDEN, APIErrorCodes.MISSING_ACCESS)
				.execute();
			await createBuilder(harness, intruder.token)
				.delete(`/instance/nameplates/${encodeURIComponent(created.id)}`)
				.expect(HTTP_STATUS.FORBIDDEN, APIErrorCodes.MISSING_ACCESS)
				.execute();
			const catalog = await createBuilder<NameplateCatalogResponse>(harness, '')
				.get('/instance/nameplates')
				.expect(HTTP_STATUS.OK)
				.execute();
			const stored = catalog.nameplates.find((item) => item.id === created.id);
			expect(stored?.name).toBe('Mon style');
		});

		it("lets instance staff update and delete another user's nameplate", async () => {
			const owner = await createTestAccount(harness);
			const staff = await createTestAccount(harness);
			await makeStaff(harness, staff);
			const created = await createNameplate(harness, owner.token);
			await createBuilder(harness, staff.token)
				.patch(`/instance/nameplates/${encodeURIComponent(created.id)}`)
				.body({name: 'Modéré'})
				.expect(HTTP_STATUS.OK)
				.execute();
			await createBuilder(harness, staff.token)
				.delete(`/instance/nameplates/${encodeURIComponent(created.id)}`)
				.expect(HTTP_STATUS.NO_CONTENT)
				.execute();
			expect(await listNameplateIds(harness)).not.toContain(created.id);
		});
	});
});
