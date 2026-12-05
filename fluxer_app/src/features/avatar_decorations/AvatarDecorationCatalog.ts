// SPDX-License-Identifier: AGPL-3.0-or-later

import {Endpoints} from '@app/features/app/constants/Endpoints';
import {http} from '@app/features/platform/transport/RestTransport';
import {Logger} from '@app/features/platform/utils/AppLogger';
import type {
	AvatarDecorationCatalog,
	AvatarDecorationImport,
	ImportAvatarDecorationsResponse,
} from '@fluxer/schema/src/domains/instance/AvatarDecorationSchemas';
import {makeAutoObservable, runInAction} from 'mobx';

const logger = new Logger('AvatarDecorationCatalog');

class Catalog {
	items: AvatarDecorationCatalog['items'] = [];
	loaded = false;
	loading = false;

	constructor() {
		makeAutoObservable(this, {}, {autoBind: true});
	}

	get byId() {
		return new Map(this.items.map((item) => [item.id, item]));
	}

	async load(): Promise<void> {
		if (this.loading || this.loaded) return;
		this.loading = true;
		try {
			const response = await http.get<AvatarDecorationCatalog>(Endpoints.INSTANCE_AVATAR_DECORATIONS);
			runInAction(() => {
				this.items = response.body.items;
				this.loaded = true;
			});
		} catch (error) {
			logger.warn('Failed to load avatar decorations', error);
		} finally {
			runInAction(() => {
				this.loading = false;
			});
		}
	}

	async importFromElwey(): Promise<ImportAvatarDecorationsResponse> {
		const response = await http.post<ImportAvatarDecorationsResponse>(
			Endpoints.INSTANCE_AVATAR_DECORATIONS_IMPORT_ELWEY,
			{body: {}},
		);
		runInAction(() => {
			this.items = response.body.catalog.items;
			this.loaded = true;
		});
		return response.body;
	}

	async replaceCatalog(payload: AvatarDecorationImport): Promise<AvatarDecorationCatalog> {
		const response = await http.put<AvatarDecorationCatalog>(Endpoints.INSTANCE_AVATAR_DECORATIONS, {body: payload});
		runInAction(() => {
			this.items = response.body.items;
			this.loaded = true;
		});
		return response.body;
	}
}

export default new Catalog();
