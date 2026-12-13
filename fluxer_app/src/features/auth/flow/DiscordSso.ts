// SPDX-License-Identifier: AGPL-3.0-or-later

import type {InstanceSsoConfig} from '@app/features/app/state/RuntimeConfig';
import {DISCORD_SSO_TRAIT} from '@fluxer/constants/src/SsoConstants';

export function isDiscordSso(config: Pick<InstanceSsoConfig, 'enabled' | 'provider_trait'> | null): boolean {
	return config?.enabled === true && config.provider_trait === DISCORD_SSO_TRAIT;
}
