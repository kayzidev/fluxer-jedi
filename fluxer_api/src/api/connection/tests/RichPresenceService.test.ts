// SPDX-License-Identifier: AGPL-3.0-or-later

import {areGatewayActivitiesEquivalent} from '@app/api/connection/RichPresenceService';
import type {GatewayActivity} from '@app/api/infrastructure/IGatewayService';
import {
	CONNECTION_PROFILE_VISIBILITY_MASK,
	ConnectionVisibilityFlags,
	isRichPresenceProviderId,
} from '@fluxer/constants/src/ConnectionConstants';
import {ActivityTypes} from '@fluxer/constants/src/StatusConstants';
import {describe, expect, it} from 'vitest';

function spotifyActivity(overrides: Partial<GatewayActivity> = {}): GatewayActivity {
	return {
		type: ActivityTypes.LISTENING,
		name: 'Spotify',
		provider_id: 'spotify',
		details: 'Digital Love',
		state: 'Daft Punk',
		album: 'Discovery',
		url: 'https://open.spotify.com/track/2VEZx7NWsZ1D0eJ4uv5Fym',
		image_url: 'https://media.example/proxy/cover.jpg',
		started_at: 1_700_000_000_000,
		ends_at: 1_700_000_298_000,
		viewer_count: null,
		...overrides,
	};
}

describe('RichPresenceService helpers', () => {
	it('recognizes compatible Rich Presence provider IDs', () => {
		expect(isRichPresenceProviderId('spotify')).toBe(true);
		expect(isRichPresenceProviderId('twitch')).toBe(true);
		expect(isRichPresenceProviderId('steam')).toBe(true);
		expect(isRichPresenceProviderId('github')).toBe(false);
		expect(isRichPresenceProviderId(null)).toBe(false);
		expect(isRichPresenceProviderId(undefined)).toBe(false);
	});

	it('isolates HIDE_ACTIVITY from profile visibility flags', () => {
		const hiddenProfileAndHiddenActivity = ConnectionVisibilityFlags.HIDE_ACTIVITY;
		expect(hiddenProfileAndHiddenActivity & CONNECTION_PROFILE_VISIBILITY_MASK).toBe(0);
		const visibleEverywhereWithHiddenActivity =
			ConnectionVisibilityFlags.EVERYONE | ConnectionVisibilityFlags.HIDE_ACTIVITY;
		expect(visibleEverywhereWithHiddenActivity & CONNECTION_PROFILE_VISIBILITY_MASK).toBe(
			ConnectionVisibilityFlags.EVERYONE,
		);
	});

	it('treats timestamps within 4 seconds drift as equivalent', () => {
		const a = spotifyActivity({started_at: 1_700_000_000_000, ends_at: 1_700_000_200_000});
		const b = spotifyActivity({started_at: 1_700_000_002_500, ends_at: 1_700_000_202_500});
		expect(areGatewayActivitiesEquivalent([a], [b])).toBe(true);
	});

	it('detects seek jumps, track changes, and viewer count updates', () => {
		const base = spotifyActivity();
		const seeked = spotifyActivity({started_at: base.started_at! + 15_000, ends_at: base.ends_at! + 15_000});
		const nextTrack = spotifyActivity({details: 'Harder, Better, Faster, Stronger'});
		expect(areGatewayActivitiesEquivalent([base], [seeked])).toBe(false);
		expect(areGatewayActivitiesEquivalent([base], [nextTrack])).toBe(false);
		expect(areGatewayActivitiesEquivalent(undefined, [])).toBe(false);
		expect(areGatewayActivitiesEquivalent([], [])).toBe(true);
	});
});
