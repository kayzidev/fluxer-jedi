// SPDX-License-Identifier: AGPL-3.0-or-later

import {Config} from '@app/api/Config';
import {fetchOne, upsertOne} from '@app/api/database/CassandraQueryExecution';
import type {InstanceConfigurationRow} from '@app/api/database/types/InstanceConfigTypes';
import {InstanceConfiguration} from '@app/api/Tables';
import {
	type AvatarDecorationCatalog,
	AvatarDecorationImport,
} from '@fluxer/schema/src/domains/instance/AvatarDecorationSchemas';

const key = 'avatar_decorations';
const query = InstanceConfiguration.selectCql({where: InstanceConfiguration.where.eq('key'), limit: 1});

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
