// SPDX-License-Identifier: AGPL-3.0-or-later

import {Config} from '@app/api/Config';
import {fetchOne, upsertOne} from '@app/api/database/CassandraQueryExecution';
import type {InstanceConfigurationRow} from '@app/api/database/types/InstanceConfigTypes';
import {Logger} from '@app/api/Logger';
import {InstanceConfiguration} from '@app/api/Tables';
import {ServiceUnavailableError} from '@fluxer/errors/src/domains/core/ServiceUnavailableError';
import {
	type AvatarDecorationCatalog,
	AvatarDecorationImport,
	type ImportAvatarDecorationsResponse,
} from '@fluxer/schema/src/domains/instance/AvatarDecorationSchemas';

const key = 'avatar_decorations';
const query = InstanceConfiguration.selectCql({where: InstanceConfiguration.where.eq('key'), limit: 1});
const ELWEY_COLLECTIBLES_URL = 'https://elwey.fr/api/collectibles';
const ELWEY_FETCH_TIMEOUT_MS = 15_000;
const ELWEY_ASSET_PATTERN = /^(a_)?[a-f0-9]{32}$/;
const MAX_AVATAR_DECORATIONS = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readCatalog(): Promise<AvatarDecorationImport> {
	const row = await fetchOne<InstanceConfigurationRow>(query, {key});
	return row?.value ? AvatarDecorationImport.parse(JSON.parse(row.value)) : {items: []};
}

export async function hasAvatarDecoration(id: string): Promise<boolean> {
	return (await readCatalog()).items.some((item) => item.id === id);
}

export async function getAvatarDecorations(): Promise<AvatarDecorationCatalog> {
	const {items} = await readCatalog();
	const root = new URL('/avatar-decorations/', Config.endpoints.webApp);
	return {
		items: items.map((item) => ({
			...item,
			image_url: new URL(`${item.id}.png`, root).href,
			animated_url: item.animated ? new URL(`${item.id}.apng`, root).href : null,
		})),
	};
}

export async function putAvatarDecorations(catalog: AvatarDecorationImport): Promise<void> {
	await upsertOne(InstanceConfiguration.upsertAll({key, value: JSON.stringify(catalog), updated_at: new Date()}));
}

export async function importAvatarDecorationsFromElwey(): Promise<ImportAvatarDecorationsResponse> {
	let response: Response;
	try {
		response = await fetch(ELWEY_COLLECTIBLES_URL, {
			method: 'GET',
			headers: {Accept: 'application/json'},
			signal: AbortSignal.timeout(ELWEY_FETCH_TIMEOUT_MS),
		});
	} catch (error) {
		Logger.error({error}, 'Failed to fetch elwey.fr collectibles catalog for avatar decorations');
		throw new ServiceUnavailableError();
	}

	if (!response.ok) {
		Logger.error({status: response.status}, 'elwey.fr collectibles catalog returned non-OK status');
		throw new ServiceUnavailableError();
	}

	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		Logger.error({error}, 'Failed to parse elwey.fr collectibles JSON for avatar decorations');
		throw new ServiceUnavailableError();
	}

	if (!isRecord(payload) || !Array.isArray(payload.categories)) {
		throw new ServiceUnavailableError();
	}

	const collectionByAsset = new Map<string, string>();
	if (Array.isArray(payload.collections)) {
		for (const rawCollection of payload.collections) {
			if (!isRecord(rawCollection) || !Array.isArray(rawCollection.items)) continue;
			const collectionTitle =
				(typeof rawCollection.nameEn === 'string' && rawCollection.nameEn.trim()) ||
				(typeof rawCollection.name === 'string' && rawCollection.name.trim()) ||
				'';
			if (!collectionTitle) continue;
			for (const rawEntry of rawCollection.items) {
				if (!isRecord(rawEntry) || typeof rawEntry.asset !== 'string') continue;
				if (!collectionByAsset.has(rawEntry.asset)) {
					collectionByAsset.set(rawEntry.asset, collectionTitle);
				}
			}
		}
	}

	const decorationsCategory = payload.categories.find(
		(cat): cat is Record<string, unknown> =>
			isRecord(cat) && cat.id === 'avatar_decorations' && Array.isArray(cat.items),
	);
	if (!decorationsCategory || !Array.isArray(decorationsCategory.items)) {
		throw new ServiceUnavailableError();
	}

	const existingCatalog = await readCatalog();
	const nextItemsById = new Map(existingCatalog.items.map((item) => [item.id, item]));

	let imported = 0;
	let updated = 0;

	for (const rawItem of decorationsCategory.items) {
		if (!isRecord(rawItem) || typeof rawItem.asset !== 'string') continue;
		const asset = rawItem.asset.trim();
		if (!ELWEY_ASSET_PATTERN.test(asset)) continue;

		const id = asset.replace(/^a_/, '');
		const existing = nextItemsById.get(id);
		if (!existing && nextItemsById.size >= MAX_AVATAR_DECORATIONS) {
			break;
		}

		const displayName =
			(typeof rawItem.displayName === 'string' && rawItem.displayName.trim()) ||
			(typeof rawItem.slug === 'string' && rawItem.slug.trim()) ||
			asset;
		const name = displayName.slice(0, 100);
		const category = (collectionByAsset.get(asset) ?? 'Elwey').slice(0, 100) || 'Elwey';
		const animated =
			typeof rawItem.animated === 'boolean' ? rawItem.animated : (existing?.animated ?? asset.startsWith('a_'));

		nextItemsById.set(id, {id, name, category, animated});
		if (existing) {
			updated += 1;
		} else {
			imported += 1;
		}
	}

	const mergedItems = Array.from(nextItemsById.values());
	await putAvatarDecorations(AvatarDecorationImport.parse({items: mergedItems}));
	const catalog = await getAvatarDecorations();
	return {
		imported,
		updated,
		total: mergedItems.length,
		catalog,
	};
}
