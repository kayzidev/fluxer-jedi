// SPDX-License-Identifier: AGPL-3.0-or-later

import {type ActivityType, isActivityType} from '@fluxer/constants/src/StatusConstants';

export interface GatewayActivityPayload {
	readonly type: number;
	readonly name: string;
	readonly provider_id: string;
	readonly details?: string | null;
	readonly state?: string | null;
	readonly album?: string | null;
	readonly url?: string | null;
	readonly image_url?: string | null;
	readonly started_at?: number | null;
	readonly ends_at?: number | null;
	readonly viewer_count?: number | null;
}

export interface PresenceActivity {
	readonly type: ActivityType;
	readonly name: string;
	readonly providerId: string;
	readonly details: string | null;
	readonly state: string | null;
	readonly album: string | null;
	readonly url: string | null;
	readonly imageUrl: string | null;
	readonly startedAt: number | null;
	readonly endsAt: number | null;
	readonly viewerCount: number | null;
}

export const EMPTY_PRESENCE_ACTIVITIES: ReadonlyArray<PresenceActivity> = Object.freeze([]);

function optionalString(value: unknown): string | null {
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function optionalNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function optionalHttpsUrl(value: unknown): string | null {
	const raw = optionalString(value);
	if (!raw) return null;
	const parsed = URL.parse(raw);
	if (!parsed) return null;
	if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
		return parsed.toString();
	}
	return null;
}

export function fromGatewayActivities(raw: unknown): ReadonlyArray<PresenceActivity> {
	if (!Array.isArray(raw) || raw.length === 0) {
		return EMPTY_PRESENCE_ACTIVITIES;
	}
	const result: Array<PresenceActivity> = [];
	for (const entry of raw) {
		if (typeof entry !== 'object' || entry === null) continue;
		const record = entry as Record<string, unknown>;
		const type = record['type'];
		const name = optionalString(record['name']);
		const providerId = optionalString(record['provider_id']);
		if (!isActivityType(type) || !name || !providerId) continue;
		result.push({
			type,
			name,
			providerId,
			details: optionalString(record['details']),
			state: optionalString(record['state']),
			album: optionalString(record['album']),
			url: optionalHttpsUrl(record['url']),
			imageUrl: optionalHttpsUrl(record['image_url']),
			startedAt: optionalNumber(record['started_at']),
			endsAt: optionalNumber(record['ends_at']),
			viewerCount: optionalNumber(record['viewer_count']),
		});
	}
	return result.length > 0 ? result : EMPTY_PRESENCE_ACTIVITIES;
}

export function arePresenceActivitiesEqual(
	left: ReadonlyArray<PresenceActivity> | undefined,
	right: ReadonlyArray<PresenceActivity> | undefined,
): boolean {
	const a = left ?? EMPTY_PRESENCE_ACTIVITIES;
	const b = right ?? EMPTY_PRESENCE_ACTIVITIES;
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i += 1) {
		const itemA = a[i]!;
		const itemB = b[i]!;
		if (
			itemA.type !== itemB.type ||
			itemA.name !== itemB.name ||
			itemA.providerId !== itemB.providerId ||
			itemA.details !== itemB.details ||
			itemA.state !== itemB.state ||
			itemA.album !== itemB.album ||
			itemA.url !== itemB.url ||
			itemA.imageUrl !== itemB.imageUrl ||
			itemA.startedAt !== itemB.startedAt ||
			itemA.endsAt !== itemB.endsAt ||
			itemA.viewerCount !== itemB.viewerCount
		) {
			return false;
		}
	}
	return true;
}
