// SPDX-License-Identifier: AGPL-3.0-or-later

import type {InstanceInfo} from '@app/features/auth/flow/instance_selector/InstanceDirectoryStorage';

export const JEDI_DEFAULT_INSTANCE_NAME = 'Le Temple Jedi';

export const JEDI_DEFAULT_INSTANCE_HOST = 'fluxer.kayzi.fr';

export const JEDI_JOIN_SERVER_LABEL = 'Rejoindre le serveur';

export const JEDI_DEFAULT_INSTANCE_URL = `https://${JEDI_DEFAULT_INSTANCE_HOST}`;

function hostOf(value: string): string | null {
	try {
		return new URL(value.includes('://') ? value : `https://${value}`).host.toLowerCase();
	} catch {
		return null;
	}
}

export function isJediDefaultInstanceInfo(instance: InstanceInfo): boolean {
	return (
		hostOf(instance.domain) === JEDI_DEFAULT_INSTANCE_HOST ||
		hostOf(instance.instanceKey) === JEDI_DEFAULT_INSTANCE_HOST
	);
}
