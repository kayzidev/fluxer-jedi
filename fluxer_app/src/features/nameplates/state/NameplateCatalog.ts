// SPDX-License-Identifier: AGPL-3.0-or-later

import {Endpoints} from '@app/features/app/constants/Endpoints';
import {http} from '@app/features/platform/transport/RestTransport';
import {Logger} from '@app/features/platform/utils/AppLogger';
import {BUILTIN_NAMEPLATES, type NameplateDefinition} from '@fluxer/constants/src/NameplateConstants';
import type {NameplateCatalogResponse} from '@fluxer/schema/src/domains/instance/NameplateSchemas';
import {makeAutoObservable, runInAction} from 'mobx';

const logger = new Logger('NameplateCatalog');
const REFRESH_COOLDOWN_MS = 15_000;

class NameplateCatalogStore {
	items: Array<NameplateDefinition> = [...BUILTIN_NAMEPLATES];
	version = 0;
	hasLoaded = false;
	isLoading = false;
	private inFlightPromise: Promise<void> | null = null;
	private lastFetchedAt = 0;

	constructor() {
		makeAutoObservable(this, {}, {autoBind: true});
	}

	get byId(): ReadonlyMap<string, NameplateDefinition> {
		const map = new Map<string, NameplateDefinition>();
		for (const item of this.items) {
			map.set(item.id, item);
		}
		return map;
	}

	get categories(): Array<string> {
		const seen = new Set<string>();
		const result: Array<string> = [];
		for (const item of this.items) {
			const category = item.category.trim();
			if (category && !seen.has(category)) {
				seen.add(category);
				result.push(category);
			}
		}
		return result;
	}

	getById(id: string | null | undefined): NameplateDefinition | undefined {
		if (!id) return undefined;
		const found = this.byId.get(id);
		if (!found && !id.startsWith('preset:')) {
			void this.ensureLoaded(Date.now() - this.lastFetchedAt > REFRESH_COOLDOWN_MS);
		}
		return found;
	}

	async ensureLoaded(force = false): Promise<void> {
		if (!force && this.hasLoaded) {
			return;
		}
		if (this.inFlightPromise) {
			return this.inFlightPromise;
		}
		const request = (async () => {
			runInAction(() => {
				this.isLoading = true;
			});
			try {
				const response = await http.get<NameplateCatalogResponse>(Endpoints.INSTANCE_NAMEPLATES);
				runInAction(() => {
					this.items = response.body.nameplates;
					this.version = response.body.version;
					this.hasLoaded = true;
					this.lastFetchedAt = Date.now();
				});
			} catch (error) {
				logger.warn('Failed to fetch nameplate catalog; using built-in presets', error);
			} finally {
				runInAction(() => {
					this.isLoading = false;
					this.inFlightPromise = null;
				});
			}
		})();
		this.inFlightPromise = request;
		return request;
	}

	replaceCatalog(catalog: NameplateCatalogResponse): void {
		this.items = catalog.nameplates;
		this.version = catalog.version;
		this.hasLoaded = true;
		this.lastFetchedAt = Date.now();
	}

	upsertNameplate(nameplate: NameplateDefinition): void {
		const index = this.items.findIndex((item) => item.id === nameplate.id);
		if (index >= 0) {
			const next = [...this.items];
			next[index] = nameplate;
			this.items = next;
		} else {
			this.items = [nameplate, ...this.items];
		}
		this.version += 1;
	}

	removeNameplate(nameplateId: string): void {
		this.items = this.items.filter((item) => item.id !== nameplateId);
		this.version += 1;
	}
}

const NameplateCatalog = new NameplateCatalogStore();
export default NameplateCatalog;
