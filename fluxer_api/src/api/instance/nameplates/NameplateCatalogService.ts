// SPDX-License-Identifier: AGPL-3.0-or-later

import crypto from 'node:crypto';
import {Config} from '@app/api/Config';
import {fetchOne, upsertOne} from '@app/api/database/CassandraQueryExecution';
import type {InstanceConfigurationRow} from '@app/api/database/types/InstanceConfigTypes';
import type {EntityAssetService, PreparedAssetUpload} from '@app/api/infrastructure/EntityAssetService';
import {
	assetReferenceHash,
	assetStorageKey,
	isBrandingAssetReference,
	resolveBrandingAsset,
	toStoredBrandingAsset,
} from '@app/api/instance/InstanceAssetReferences';
import {Logger} from '@app/api/Logger';
import {isInstanceStaff} from '@app/api/middleware/AuthMiddleware';
import {getEntityAssetService} from '@app/api/middleware/ServiceSingletons';
import type {User} from '@app/api/models/User';
import {InstanceConfiguration} from '@app/api/Tables';
import {APIErrorCodes} from '@fluxer/constants/src/ApiErrorCodes';
import {
	BUILTIN_NAMEPLATES,
	isBuiltinNameplateId,
	isSafeExternalNameplateUrl,
	NAMEPLATE_CATEGORY_MAX_LENGTH,
	NAMEPLATE_HEX_COLOR_PATTERN,
	NAMEPLATE_MAX_CUSTOM_ITEMS,
	NAMEPLATE_NAME_MAX_LENGTH,
	type NameplateAnimation,
	type NameplateDefinition,
	type NameplateKind,
} from '@fluxer/constants/src/NameplateConstants';
import {ValidationErrorCodes} from '@fluxer/constants/src/ValidationErrorCodes';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';
import {MissingAccessError} from '@fluxer/errors/src/domains/core/MissingAccessError';
import {NotFoundError} from '@fluxer/errors/src/domains/core/NotFoundError';
import {ServiceUnavailableError} from '@fluxer/errors/src/domains/core/ServiceUnavailableError';
import type {
	CreateNameplateRequest,
	ImportNameplatesResponse,
	NameplateCatalogResponse,
	NameplateDefinitionResponse,
	UpdateNameplateRequest,
} from '@fluxer/schema/src/domains/instance/NameplateSchemas';

function generateNameplateNumericId(): bigint {
	const timestampPart = BigInt(Date.now()) << 20n;
	const randomPart = BigInt(crypto.randomInt(0, 1 << 20));
	return timestampPart | randomPart;
}

const CUSTOM_NAMEPLATES_CONFIG_KEY = 'custom_nameplates';
const CACHE_TTL_MS = 5_000;

const FETCH_CUSTOM_NAMEPLATES_QUERY = InstanceConfiguration.selectCql({
	where: InstanceConfiguration.where.eq('key'),
	limit: 1,
});

interface StoredCustomNameplate {
	id: string;
	snowflake_id: string;
	name: string;
	category: string;
	kind: NameplateKind;
	accent_color: string | null;
	fade_mask: boolean;
	colors?: Array<string>;
	angle?: number;
	animation?: NameplateAnimation;
	asset_ref?: string | null;
	asset_url?: string | null;
	static_url?: string | null;
	animated?: boolean;
	created_by?: string;
	created_at: string;
}

interface StoredNameplatesDocument {
	version: number;
	items: Array<StoredCustomNameplate>;
}

interface CacheEntry {
	doc: StoredNameplatesDocument;
	expiresAt: number;
}

let catalogCache: CacheEntry | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStoredItem(raw: unknown): StoredCustomNameplate | null {
	if (!isRecord(raw)) return null;
	if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || typeof raw.kind !== 'string') {
		return null;
	}
	if (raw.kind !== 'css' && raw.kind !== 'image' && raw.kind !== 'video') {
		return null;
	}
	const category = typeof raw.category === 'string' && raw.category.trim().length > 0 ? raw.category.trim() : 'Custom';
	const accentColor =
		typeof raw.accent_color === 'string' && NAMEPLATE_HEX_COLOR_PATTERN.test(raw.accent_color)
			? raw.accent_color
			: null;
	const fadeMask = typeof raw.fade_mask === 'boolean' ? raw.fade_mask : true;
	const createdAt = typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString();
	const snowflakeId = typeof raw.snowflake_id === 'string' ? raw.snowflake_id : '0';
	const colors = Array.isArray(raw.colors)
		? raw.colors.filter((c): c is string => typeof c === 'string' && NAMEPLATE_HEX_COLOR_PATTERN.test(c))
		: undefined;
	const angle = typeof raw.angle === 'number' && Number.isFinite(raw.angle) ? Math.round(raw.angle) : undefined;
	const animation =
		raw.animation === 'none' ||
		raw.animation === 'shimmer' ||
		raw.animation === 'aurora' ||
		raw.animation === 'pulse' ||
		raw.animation === 'wave' ||
		raw.animation === 'cyber'
			? raw.animation
			: undefined;
	const assetRef = typeof raw.asset_ref === 'string' ? raw.asset_ref : null;
	const assetUrl = typeof raw.asset_url === 'string' ? raw.asset_url : null;
	const staticUrl = typeof raw.static_url === 'string' ? raw.static_url : null;
	const animated = typeof raw.animated === 'boolean' ? raw.animated : undefined;
	const createdBy = typeof raw.created_by === 'string' && /^\d+$/.test(raw.created_by) ? raw.created_by : undefined;

	return {
		id: raw.id,
		snowflake_id: snowflakeId,
		name: raw.name,
		category,
		kind: raw.kind,
		accent_color: accentColor,
		fade_mask: fadeMask,
		...(colors && colors.length >= 2 ? {colors} : {}),
		...(angle !== undefined ? {angle} : {}),
		...(animation ? {animation} : {}),
		...(assetRef ? {asset_ref: assetRef} : {}),
		...(assetUrl ? {asset_url: assetUrl} : {}),
		...(staticUrl ? {static_url: staticUrl} : {}),
		...(animated !== undefined ? {animated} : {}),
		...(createdBy ? {created_by: createdBy} : {}),
		created_at: createdAt,
	};
}

function parseDocument(rawValue: string | null): StoredNameplatesDocument {
	if (!rawValue) {
		return {version: 0, items: []};
	}
	try {
		const parsed: unknown = JSON.parse(rawValue);
		if (!isRecord(parsed)) {
			return {version: 0, items: []};
		}
		const version = typeof parsed.version === 'number' && Number.isInteger(parsed.version) ? parsed.version : 0;
		const items = Array.isArray(parsed.items)
			? parsed.items.map(parseStoredItem).filter((item): item is StoredCustomNameplate => item !== null)
			: [];
		return {version, items};
	} catch (error) {
		Logger.error({error}, 'Failed to parse stored custom_nameplates configuration');
		return {version: 0, items: []};
	}
}

function resolveStoredItem(item: StoredCustomNameplate): NameplateDefinitionResponse {
	const mediaEndpoint = Config.endpoints.media;
	let resolvedAssetUrl: string | null = item.asset_url ?? null;
	if (item.asset_ref && isBrandingAssetReference(item.asset_ref)) {
		resolvedAssetUrl = resolveBrandingAsset(item.asset_ref, mediaEndpoint);
	}
	return {
		id: item.id,
		name: item.name,
		category: item.category,
		kind: item.kind,
		builtin: false,
		accent_color: item.accent_color,
		fade_mask: item.fade_mask,
		...(item.colors ? {colors: [...item.colors]} : {}),
		...(item.angle !== undefined ? {angle: item.angle} : {}),
		...(item.animation ? {animation: item.animation} : {}),
		...(resolvedAssetUrl !== null ? {asset_url: resolvedAssetUrl} : {}),
		...(item.static_url !== undefined ? {static_url: item.static_url} : {}),
		...(item.animated !== undefined ? {animated: item.animated} : {}),
		...(item.created_by ? {created_by: item.created_by} : {}),
		created_at: item.created_at,
	};
}

function mapBuiltinToResponse(item: NameplateDefinition): NameplateDefinitionResponse {
	return {
		id: item.id,
		name: item.name,
		category: item.category,
		kind: item.kind,
		builtin: true,
		accent_color: item.accent_color,
		fade_mask: item.fade_mask,
		...(item.colors ? {colors: [...item.colors]} : {}),
		...(item.angle !== undefined ? {angle: item.angle} : {}),
		...(item.animation ? {animation: item.animation} : {}),
		...(item.asset_url !== undefined ? {asset_url: item.asset_url} : {}),
		...(item.static_url !== undefined ? {static_url: item.static_url} : {}),
		...(item.animated !== undefined ? {animated: item.animated} : {}),
	};
}

async function readStoredDocument(forceFresh = false): Promise<StoredNameplatesDocument> {
	const now = Date.now();
	if (!forceFresh && catalogCache && catalogCache.expiresAt > now) {
		return catalogCache.doc;
	}
	const row = await fetchOne<InstanceConfigurationRow>(FETCH_CUSTOM_NAMEPLATES_QUERY, {
		key: CUSTOM_NAMEPLATES_CONFIG_KEY,
	});
	const doc = parseDocument(row?.value ?? null);
	catalogCache = {doc, expiresAt: now + CACHE_TTL_MS};
	return doc;
}

async function writeStoredDocument(doc: StoredNameplatesDocument): Promise<void> {
	await upsertOne(
		InstanceConfiguration.upsertAll({
			key: CUSTOM_NAMEPLATES_CONFIG_KEY,
			value: JSON.stringify(doc),
			updated_at: new Date(),
		}),
	);
	catalogCache = {doc, expiresAt: Date.now() + CACHE_TTL_MS};
}

async function deleteUnusedAssetRef(
	entityAssetService: EntityAssetService,
	assetRef: string | null | undefined,
): Promise<void> {
	if (!assetRef || !isBrandingAssetReference(assetRef)) {
		return;
	}
	try {
		const storageKey = assetStorageKey(assetRef);
		const parts = assetRef.split('/');
		const entityIdStr = parts[1];
		const hash = assetReferenceHash(assetRef);
		if (!entityIdStr || !/^\d+$/.test(entityIdStr)) {
			return;
		}
		await entityAssetService.commitAssetChanges([
			{
				newHash: null,
				previousHash: hash,
				isAnimated: hash.startsWith('a_'),
				newS3Key: null,
				previousS3Key: storageKey,
				newCdnUrl: null,
				previousCdnUrl: null,
				previousReference: {
					assetType: 'branding',
					entityType: 'instance',
					entityId: entityIdStr,
					hash,
				},
				newReference: null,
				_uploaded: false,
			},
		]);
	} catch (error) {
		Logger.warn({error, assetRef}, 'Failed to queue deleted nameplate asset cleanup');
	}
}

function assertCanManageNameplate(item: StoredCustomNameplate, user: User): void {
	if (isInstanceStaff(user)) {
		return;
	}
	if (item.created_by !== undefined && item.created_by === user.id.toString()) {
		return;
	}
	throw new MissingAccessError();
}

export async function getNameplateCatalog(): Promise<NameplateCatalogResponse> {
	const doc = await readStoredDocument();
	const builtin = BUILTIN_NAMEPLATES.map(mapBuiltinToResponse);
	const custom = doc.items.map(resolveStoredItem);
	return {
		version: doc.version,
		nameplates: [...custom, ...builtin],
	};
}

export async function isValidNameplateId(nameplateId: string): Promise<boolean> {
	if (isBuiltinNameplateId(nameplateId)) {
		return true;
	}
	const doc = await readStoredDocument();
	return doc.items.some((item) => item.id === nameplateId);
}

export async function createCustomNameplate(
	data: CreateNameplateRequest,
	uploader: User,
): Promise<NameplateDefinitionResponse> {
	const doc = await readStoredDocument(true);
	if (doc.items.length >= NAMEPLATE_MAX_CUSTOM_ITEMS) {
		throw InputValidationError.fromCode('name', ValidationErrorCodes.INVALID_FORMAT);
	}
	const snowflakeId = generateNameplateNumericId();
	const id = `custom:${snowflakeId.toString()}`;
	const entityAssetService = getEntityAssetService();
	let preparedUpload: PreparedAssetUpload | null = null;
	let assetRef: string | null = null;
	let assetUrl: string | null = null;
	let animated = data.animated;

	if (data.kind === 'image' && data.image) {
		preparedUpload = await entityAssetService.prepareAssetUpload({
			assetType: 'branding',
			entityType: 'instance',
			entityId: snowflakeId,
			previousHash: null,
			base64Image: data.image,
			errorPath: 'image',
			uploader,
			enforceDimensions: false,
		});
		const stored = toStoredBrandingAsset(preparedUpload.newCdnUrl, Config.endpoints.media);
		assetRef = stored ?? null;
		animated = preparedUpload.isAnimated;
	} else if (data.kind === 'image' || data.kind === 'video') {
		if (!data.asset_url || !isSafeExternalNameplateUrl(data.asset_url)) {
			throw InputValidationError.fromCode('asset_url', ValidationErrorCodes.INVALID_URL_FORMAT);
		}
		assetUrl = data.asset_url;
		if (data.kind === 'video') {
			animated = true;
		} else if (animated === undefined) {
			animated = /\.(?:gif|webp|apng)(?:\?|$)/i.test(data.asset_url);
		}
	}

	const staticUrl =
		data.kind === 'video' && data.static_url && isSafeExternalNameplateUrl(data.static_url) ? data.static_url : null;

	const storedItem: StoredCustomNameplate = {
		id,
		snowflake_id: snowflakeId.toString(),
		name: data.name.trim(),
		category: data.category.trim() || 'Custom',
		kind: data.kind,
		accent_color: data.accent_color ?? null,
		fade_mask: data.fade_mask,
		...(data.kind === 'css'
			? {
					colors: data.colors ? [...data.colors] : ['#0f172a', '#38bdf8'],
					angle: data.angle ?? 115,
					animation: data.animation ?? 'shimmer',
					animated: (data.animation ?? 'shimmer') !== 'none',
				}
			: {}),
		...(assetRef ? {asset_ref: assetRef} : {}),
		...(assetUrl ? {asset_url: assetUrl} : {}),
		...(staticUrl ? {static_url: staticUrl} : {}),
		...(animated !== undefined ? {animated} : {}),
		created_by: uploader.id.toString(),
		created_at: new Date().toISOString(),
	};

	try {
		const nextDoc: StoredNameplatesDocument = {
			version: doc.version + 1,
			items: [storedItem, ...doc.items],
		};
		await writeStoredDocument(nextDoc);
		if (preparedUpload) {
			await entityAssetService.commitAssetChanges([preparedUpload]);
		}
	} catch (error) {
		if (preparedUpload) {
			await entityAssetService.rollbackAssetUpload(preparedUpload);
		}
		throw error;
	}

	return resolveStoredItem(storedItem);
}

export async function updateCustomNameplate(
	nameplateId: string,
	data: UpdateNameplateRequest,
	uploader: User,
): Promise<NameplateDefinitionResponse> {
	const doc = await readStoredDocument(true);
	const index = doc.items.findIndex((item) => item.id === nameplateId);
	if (index === -1) {
		throw new NotFoundError({code: APIErrorCodes.NOT_FOUND});
	}
	const existing = doc.items[index];
	assertCanManageNameplate(existing, uploader);
	const entityAssetService = getEntityAssetService();
	const nextKind = data.kind ?? existing.kind;
	let preparedUpload: PreparedAssetUpload | null = null;
	let nextAssetRef = existing.asset_ref ?? null;
	let nextAssetUrl = existing.asset_url ?? null;
	let nextStaticUrl = existing.static_url ?? null;
	let nextAnimated = data.animated ?? existing.animated;
	let replacedAssetRef: string | null = null;

	if (nextKind === 'image' && data.image) {
		const entityId = /^\d+$/.test(existing.snowflake_id) ? BigInt(existing.snowflake_id) : generateNameplateNumericId();
		preparedUpload = await entityAssetService.prepareAssetUpload({
			assetType: 'branding',
			entityType: 'instance',
			entityId,
			previousHash: existing.asset_ref ? assetReferenceHash(existing.asset_ref) : null,
			base64Image: data.image,
			errorPath: 'image',
			uploader,
			enforceDimensions: false,
		});
		const stored = toStoredBrandingAsset(preparedUpload.newCdnUrl, Config.endpoints.media);
		if (existing.asset_ref && existing.asset_ref !== stored) {
			replacedAssetRef = existing.asset_ref;
		}
		nextAssetRef = stored ?? null;
		nextAssetUrl = null;
		nextAnimated = preparedUpload.isAnimated;
	} else if (nextKind === 'image' || nextKind === 'video') {
		if (data.asset_url !== undefined) {
			if (data.asset_url && !isSafeExternalNameplateUrl(data.asset_url)) {
				throw InputValidationError.fromCode('asset_url', ValidationErrorCodes.INVALID_URL_FORMAT);
			}
			if (existing.asset_ref && data.asset_url) {
				replacedAssetRef = existing.asset_ref;
				nextAssetRef = null;
			}
			nextAssetUrl = data.asset_url ?? null;
		}
		if (nextKind === 'video') {
			nextAnimated = true;
			if (data.static_url !== undefined) {
				if (data.static_url && !isSafeExternalNameplateUrl(data.static_url)) {
					throw InputValidationError.fromCode('static_url', ValidationErrorCodes.INVALID_URL_FORMAT);
				}
				nextStaticUrl = data.static_url ?? null;
			}
		}
	} else if (nextKind === 'css') {
		if (existing.asset_ref) {
			replacedAssetRef = existing.asset_ref;
		}
		nextAssetRef = null;
		nextAssetUrl = null;
		nextStaticUrl = null;
	}

	const nextColors = data.colors ?? existing.colors ?? ['#0f172a', '#38bdf8'];
	const nextAngle = data.angle ?? existing.angle ?? 115;
	const nextAnimation = data.animation ?? existing.animation ?? 'shimmer';

	const updatedItem: StoredCustomNameplate = {
		...existing,
		name: data.name !== undefined ? data.name.trim() : existing.name,
		category: data.category !== undefined ? data.category.trim() || 'Custom' : existing.category,
		kind: nextKind,
		accent_color: data.accent_color !== undefined ? (data.accent_color ?? null) : existing.accent_color,
		fade_mask: data.fade_mask !== undefined ? data.fade_mask : existing.fade_mask,
		...(nextKind === 'css'
			? {
					colors: [...nextColors],
					angle: nextAngle,
					animation: nextAnimation,
					animated: nextAnimation !== 'none',
					asset_ref: null,
					asset_url: null,
					static_url: null,
				}
			: {
					asset_ref: nextAssetRef,
					asset_url: nextAssetUrl,
					static_url: nextKind === 'video' ? nextStaticUrl : null,
					animated: nextAnimated,
				}),
	};

	const nextItems = [...doc.items];
	nextItems[index] = updatedItem;

	try {
		await writeStoredDocument({version: doc.version + 1, items: nextItems});
		if (preparedUpload) {
			await entityAssetService.commitAssetChanges([preparedUpload]);
		} else if (replacedAssetRef) {
			await deleteUnusedAssetRef(entityAssetService, replacedAssetRef);
		}
	} catch (error) {
		if (preparedUpload) {
			await entityAssetService.rollbackAssetUpload(preparedUpload);
		}
		throw error;
	}

	return resolveStoredItem(updatedItem);
}

export async function deleteCustomNameplate(nameplateId: string, requester: User): Promise<void> {
	const doc = await readStoredDocument(true);
	const existing = doc.items.find((item) => item.id === nameplateId);
	if (!existing) {
		throw new NotFoundError({code: APIErrorCodes.NOT_FOUND});
	}
	assertCanManageNameplate(existing, requester);
	const nextItems = doc.items.filter((item) => item.id !== nameplateId);
	await writeStoredDocument({version: doc.version + 1, items: nextItems});
	if (existing.asset_ref) {
		await deleteUnusedAssetRef(getEntityAssetService(), existing.asset_ref);
	}
}

const ELWEY_BASE_URL = 'https://elwey.fr';
const ELWEY_COLLECTIBLES_ENDPOINT = `${ELWEY_BASE_URL}/api/collectibles`;
const ELWEY_FETCH_TIMEOUT_MS = 15_000;

const ELWEY_PALETTE_HEX: Readonly<Record<string, string>> = {
	crimson: '#ef4444',
	berry: '#ec4899',
	bubble_gum: '#f472b6',
	violet: '#8b5cf6',
	cobalt: '#3b82f6',
	sky: '#38bdf8',
	teal: '#14b8a6',
	forest: '#10b981',
	clover: '#22c55e',
	lemon: '#eab308',
	black: '#18181b',
	white: '#e2e8f0',
};

function buildElweyAssetUrl(rawPath: unknown): string | null {
	if (typeof rawPath !== 'string') return null;
	const trimmed = rawPath.trim().replace(/^\/+/, '');
	if (!trimmed) return null;
	const fullUrl =
		trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `${ELWEY_BASE_URL}/${trimmed}`;
	return isSafeExternalNameplateUrl(fullUrl) ? fullUrl : null;
}

function elweyStableId(assetKey: string): string {
	const digest = crypto.createHash('sha1').update(assetKey).digest('hex').slice(0, 12);
	return `elwey:${digest}`;
}

function truncateLabel(value: string, maxLength: number): string {
	const trimmed = value.trim();
	if (trimmed.length <= maxLength) return trimmed;
	return trimmed.slice(0, maxLength).trim();
}

export async function importNameplatesFromElwey(): Promise<ImportNameplatesResponse> {
	let response: Response;
	try {
		response = await fetch(ELWEY_COLLECTIBLES_ENDPOINT, {
			headers: {Accept: 'application/json'},
			signal: AbortSignal.timeout(ELWEY_FETCH_TIMEOUT_MS),
		});
	} catch (error) {
		Logger.error({error}, 'Failed to fetch collectibles catalog from elwey.fr');
		throw new ServiceUnavailableError();
	}
	if (!response.ok) {
		Logger.error({status: response.status}, 'elwey.fr collectibles endpoint returned non-OK status');
		throw new ServiceUnavailableError();
	}

	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		Logger.error({error}, 'Failed to parse elwey.fr collectibles JSON');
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
				if (rawEntry.kind === 'nameplate' || !collectionByAsset.has(rawEntry.asset)) {
					collectionByAsset.set(rawEntry.asset, collectionTitle);
				}
			}
		}
	}

	const nameplatesCategory = payload.categories.find(
		(cat): cat is Record<string, unknown> => isRecord(cat) && cat.id === 'nameplates' && Array.isArray(cat.items),
	);
	if (!nameplatesCategory || !Array.isArray(nameplatesCategory.items)) {
		throw new ServiceUnavailableError();
	}

	const doc = await readStoredDocument(true);
	const existingById = new Map<string, StoredCustomNameplate>();
	for (const existing of doc.items) {
		existingById.set(existing.id, existing);
	}

	let imported = 0;
	let updated = 0;
	const nowIso = new Date().toISOString();
	const nextItemsById = new Map<string, StoredCustomNameplate>(existingById);

	for (const rawItem of nameplatesCategory.items) {
		if (!isRecord(rawItem)) continue;
		const assetKey = typeof rawItem.asset === 'string' ? rawItem.asset.trim() : '';
		const displayName =
			(typeof rawItem.displayName === 'string' && rawItem.displayName.trim()) ||
			(typeof rawItem.slug === 'string' && rawItem.slug.trim()) ||
			'';
		if (!assetKey || !displayName) continue;

		const webmUrl = buildElweyAssetUrl(rawItem.webmPath);
		const staticUrl = buildElweyAssetUrl(rawItem.staticPath);
		if (!webmUrl && !staticUrl) continue;

		const id = elweyStableId(assetKey);
		const existing = nextItemsById.get(id);
		if (!existing && nextItemsById.size >= NAMEPLATE_MAX_CUSTOM_ITEMS) {
			break;
		}

		const paletteKey = typeof rawItem.palette === 'string' ? rawItem.palette.trim().toLowerCase() : '';
		const accentColor = ELWEY_PALETTE_HEX[paletteKey] ?? null;
		const category =
			truncateLabel(collectionByAsset.get(assetKey) ?? 'Elwey', NAMEPLATE_CATEGORY_MAX_LENGTH) || 'Elwey';
		const name = truncateLabel(displayName, NAMEPLATE_NAME_MAX_LENGTH);
		const kind: NameplateKind = webmUrl ? 'video' : 'image';

		const item: StoredCustomNameplate = {
			id,
			snowflake_id: existing?.snowflake_id ?? '0',
			name,
			category,
			kind,
			accent_color: accentColor,
			fade_mask: false,
			asset_url: webmUrl ?? staticUrl,
			...(kind === 'video' && staticUrl ? {static_url: staticUrl} : {}),
			animated: kind === 'video',
			created_at: existing?.created_at ?? nowIso,
		};

		if (existing) {
			updated += 1;
		} else {
			imported += 1;
		}
		nextItemsById.set(id, item);
	}

	const mergedItems = Array.from(nextItemsById.values());
	const nextDoc: StoredNameplatesDocument = {
		version: doc.version + 1,
		items: mergedItems,
	};
	await writeStoredDocument(nextDoc);

	const catalog = await getNameplateCatalog();
	return {
		imported,
		updated,
		total: mergedItems.length,
		catalog,
	};
}
