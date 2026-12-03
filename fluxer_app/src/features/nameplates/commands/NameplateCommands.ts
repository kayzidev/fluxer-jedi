// SPDX-License-Identifier: AGPL-3.0-or-later

import {Endpoints} from '@app/features/app/constants/Endpoints';
import NameplateCatalog from '@app/features/nameplates/state/NameplateCatalog';
import {http} from '@app/features/platform/transport/RestTransport';
import type {NameplateDefinition} from '@fluxer/constants/src/NameplateConstants';
import type {
	CreateNameplateRequest,
	ImportNameplatesResponse,
	UpdateNameplateRequest,
} from '@fluxer/schema/src/domains/instance/NameplateSchemas';

export async function createNameplate(payload: CreateNameplateRequest): Promise<NameplateDefinition> {
	const response = await http.post<NameplateDefinition>(Endpoints.INSTANCE_NAMEPLATES, {body: payload});
	NameplateCatalog.upsertNameplate(response.body);
	return response.body;
}

export async function updateNameplate(
	nameplateId: string,
	payload: UpdateNameplateRequest,
): Promise<NameplateDefinition> {
	const response = await http.patch<NameplateDefinition>(Endpoints.INSTANCE_NAMEPLATE(nameplateId), {body: payload});
	NameplateCatalog.upsertNameplate(response.body);
	return response.body;
}

export async function deleteNameplate(nameplateId: string): Promise<void> {
	await http.delete(Endpoints.INSTANCE_NAMEPLATE(nameplateId));
	NameplateCatalog.removeNameplate(nameplateId);
}

export async function importFromElwey(): Promise<ImportNameplatesResponse> {
	const response = await http.post<ImportNameplatesResponse>(Endpoints.INSTANCE_NAMEPLATES_IMPORT_ELWEY, {body: {}});
	NameplateCatalog.replaceCatalog(response.body.catalog);
	return response.body;
}
