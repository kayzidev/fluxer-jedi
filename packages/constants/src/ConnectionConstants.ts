// SPDX-License-Identifier: AGPL-3.0-or-later

import type {ValueOf} from '@fluxer/constants/src/ValueOf';

export const ConnectionTypes = {
	BLUESKY: 'bsky',
	DOMAIN: 'domain',
	OAUTH: 'oauth',
} as const;

export type ConnectionType = ValueOf<typeof ConnectionTypes>;
export const ConnectionVisibilityFlags = {
	EVERYONE: 1 << 0,
	FRIENDS: 1 << 1,
	MUTUAL_GUILDS: 1 << 2,
	HIDE_ACTIVITY: 1 << 3,
} as const;

export const CONNECTION_PROFILE_VISIBILITY_MASK =
	ConnectionVisibilityFlags.EVERYONE | ConnectionVisibilityFlags.FRIENDS | ConnectionVisibilityFlags.MUTUAL_GUILDS;

export const ConnectionVisibilityFlagsDescriptions: Record<keyof typeof ConnectionVisibilityFlags, string> = {
	EVERYONE: 'Allow anyone to see this connection',
	FRIENDS: 'Allow friends to see this connection',
	MUTUAL_GUILDS: 'Allow members from mutual guilds to see this connection',
	HIDE_ACTIVITY: 'Hide live Rich Presence activity from this connection',
};

const RICH_PRESENCE_PROVIDER_IDS = ['spotify', 'twitch', 'steam'] as const;

export type RichPresenceProviderId = (typeof RICH_PRESENCE_PROVIDER_IDS)[number];

export function isRichPresenceProviderId(providerId: string | null | undefined): providerId is RichPresenceProviderId {
	if (!providerId) return false;
	return (RICH_PRESENCE_PROVIDER_IDS as ReadonlyArray<string>).includes(providerId);
}

export const MAX_CONNECTIONS_PER_USER = 20;
export const CONNECTION_VERIFICATION_TOKEN_LENGTH = 32;
export const CONNECTION_INITIATION_TOKEN_EXPIRY_MS = 30 * 60 * 1000;
export const MAX_CONNECTION_PROVIDERS = 20;
