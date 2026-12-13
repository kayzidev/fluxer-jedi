// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	ProviderExchangeError,
	refreshAccessToken,
	requestClientCredentialsToken,
} from '@app/api/auth/services/OidcClient';
import {sendProviderRequest} from '@app/api/auth/services/SsoUtils';
import type {UserID} from '@app/api/BrandedTypes';
import {Config} from '@app/api/Config';
import {ConnectionCredentialRepository} from '@app/api/connection/ConnectionCredentialRepository';
import {
	type ConnectionProviderIndex,
	findAvailableConnectionProvider,
	STEAM_PLAYER_SUMMARIES_URL,
	type StoredConnectionProvider,
} from '@app/api/connection/ConnectionProviders';
import {ConnectionRepository} from '@app/api/connection/ConnectionRepository';
import {openOAuthTokenSet, type StoredOAuthTokenSet, sealOAuthTokenSet} from '@app/api/connection/OAuthTokenCrypto';
import type {UserConnectionRow} from '@app/api/database/types/ConnectionTypes';
import type {GatewayActivity, IGatewayService} from '@app/api/infrastructure/IGatewayService';
import type {InstanceConfigRepository} from '@app/api/instance/InstanceConfigRepository';
import {Logger} from '@app/api/Logger';
import {chunkArray} from '@app/api/utils/ArrayUtils';
import {mapWithConcurrency} from '@app/api/utils/ConcurrencyUtils';
import * as FetchUtils from '@app/api/utils/FetchUtils';
import {parseJsonRecord} from '@app/api/utils/JsonBoundaryUtils';
import {
	ConnectionTypes,
	ConnectionVisibilityFlags,
	isRichPresenceProviderId,
} from '@fluxer/constants/src/ConnectionConstants';
import {ActivityTypes} from '@fluxer/constants/src/StatusConstants';
import * as MediaProxyUtils from '@pkgs/media_proxy_utils/src/MediaProxyUtils';
import {ms, seconds} from 'itty-time';

const TWITCH_STREAMS_URL = 'https://api.twitch.tv/helix/streams';
const TWITCH_DEFAULT_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const SPOTIFY_CURRENTLY_PLAYING_URL =
	'https://api.spotify.com/v1/me/player/currently-playing?additional_types=track,episode';
const SPOTIFY_DEFAULT_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const OAUTH_TOKENS_TTL_SECONDS = seconds('180 days');
const TOKEN_REFRESH_MARGIN_MS = ms('1 minute');
const RESPONSE_MAX_BYTES = 256 * 1024;
const CONNECTION_FETCH_CONCURRENCY = 16;
const SPOTIFY_POLL_CONCURRENCY = 6;
const PUSH_CONCURRENCY = 16;
const BATCH_LIMIT = 100;
const TIMESTAMP_DRIFT_TOLERANCE_MS = 4000;

interface TwitchAppToken {
	accessToken: string;
	expiresAt: number;
	clientId: string;
}

interface ActiveConnectionTarget {
	userId: UserID;
	providerId: string;
	provider: StoredConnectionProvider;
	subject: string;
	connection: UserConnectionRow;
}

interface SteamSessionTracker {
	gameKey: string;
	startedAt: number;
}

function proxyImageUrl(url: string | null | undefined): string | null {
	if (!url?.startsWith('https://')) return null;
	if (!Config.endpoints.media || !Config.mediaProxy.secretKey) return url;
	return MediaProxyUtils.getExternalMediaProxyURL({
		inputURL: url,
		mediaProxyEndpoint: Config.endpoints.media,
		mediaProxySecretKey: Config.mediaProxy.secretKey,
	});
}

function activityPriority(type: number): number {
	switch (type) {
		case ActivityTypes.STREAMING:
			return 0;
		case ActivityTypes.PLAYING:
			return 1;
		case ActivityTypes.LISTENING:
			return 2;
		default:
			return 3;
	}
}

function sortActivities(activities: Array<GatewayActivity>): Array<GatewayActivity> {
	return activities.sort((a, b) => activityPriority(a.type) - activityPriority(b.type));
}

function isSameActivity(left: GatewayActivity, right: GatewayActivity): boolean {
	if (
		left.type !== right.type ||
		left.name !== right.name ||
		left.provider_id !== right.provider_id ||
		(left.details ?? null) !== (right.details ?? null) ||
		(left.state ?? null) !== (right.state ?? null) ||
		(left.album ?? null) !== (right.album ?? null) ||
		(left.url ?? null) !== (right.url ?? null) ||
		(left.image_url ?? null) !== (right.image_url ?? null) ||
		(left.viewer_count ?? null) !== (right.viewer_count ?? null)
	) {
		return false;
	}
	const leftStart = left.started_at ?? null;
	const rightStart = right.started_at ?? null;
	if ((leftStart === null) !== (rightStart === null)) return false;
	if (leftStart !== null && rightStart !== null && Math.abs(leftStart - rightStart) > TIMESTAMP_DRIFT_TOLERANCE_MS) {
		return false;
	}
	const leftEnd = left.ends_at ?? null;
	const rightEnd = right.ends_at ?? null;
	if ((leftEnd === null) !== (rightEnd === null)) return false;
	if (leftEnd !== null && rightEnd !== null && Math.abs(leftEnd - rightEnd) > TIMESTAMP_DRIFT_TOLERANCE_MS) {
		return false;
	}
	return true;
}

export function areGatewayActivitiesEquivalent(
	left: ReadonlyArray<GatewayActivity> | undefined,
	right: ReadonlyArray<GatewayActivity>,
): boolean {
	if (!left) return false;
	if (left.length !== right.length) return false;
	for (let i = 0; i < left.length; i++) {
		if (!isSameActivity(left[i]!, right[i]!)) return false;
	}
	return true;
}

function parseRetryAfterMs(header: string | null): number | null {
	if (!header) return null;
	const secondsValue = Number(header);
	if (Number.isFinite(secondsValue) && secondsValue > 0) {
		return Math.min(secondsValue * 1000, ms('5 minutes'));
	}
	const dateMs = Date.parse(header);
	if (!Number.isNaN(dateMs)) {
		const delta = dateMs - Date.now();
		if (delta > 0) return Math.min(delta, ms('5 minutes'));
	}
	return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function numberOrNull(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export class RichPresenceService {
	private readonly connections = new ConnectionRepository();
	private readonly credentials = new ConnectionCredentialRepository();
	private twitchAppToken: TwitchAppToken | null = null;
	private spotifyRetryUntil = 0;
	private readonly steamSessions = new Map<string, SteamSessionTracker>();
	private readonly lastSent = new Map<string, Array<GatewayActivity>>();

	constructor(
		private readonly instanceConfigRepository: InstanceConfigRepository,
		private readonly gateway: IGatewayService,
		private readonly onGames?: (games: ReadonlyMap<UserID, GatewayActivity>) => Promise<void>,
	) {}

	async syncOnlineUsers(): Promise<{onlineUsers: number; updatedUsers: number}> {
		const providers = await this.instanceConfigRepository.getConnectionProviderIndex();
		if (!this.hasAnyRichPresenceProvider(providers)) {
			return {onlineUsers: 0, updatedUsers: 0};
		}
		const activeUsers = await this.gateway.listActivePresenceUsers();
		const activeKeys = new Set(activeUsers.map((id) => id.toString()));
		for (const key of this.lastSent.keys()) {
			if (!activeKeys.has(key)) this.lastSent.delete(key);
		}
		for (const key of this.steamSessions.keys()) {
			if (!activeKeys.has(key)) this.steamSessions.delete(key);
		}
		if (activeUsers.length === 0) {
			return {onlineUsers: 0, updatedUsers: 0};
		}
		const updatedUsers = await this.syncUsers(activeUsers, providers, false);
		return {onlineUsers: activeUsers.length, updatedUsers};
	}

	async syncSingleUser(userId: UserID): Promise<void> {
		const hasPresence = await this.gateway.hasActivePresence(userId).catch(() => false);
		if (!hasPresence) return;
		const providers = await this.instanceConfigRepository.getConnectionProviderIndex();
		await this.syncUsers([userId], providers, true);
	}

	private hasAnyRichPresenceProvider(providers: ConnectionProviderIndex): boolean {
		for (const {provider} of providers.values()) {
			if (!provider.enabled) continue;
			if (provider.kind === 'steam' || isRichPresenceProviderId(provider.id)) {
				return true;
			}
		}
		return false;
	}

	private async syncUsers(
		userIds: ReadonlyArray<UserID>,
		providers: ConnectionProviderIndex,
		forcePush: boolean,
	): Promise<number> {
		const userConnections = await mapWithConcurrency(userIds, CONNECTION_FETCH_CONCURRENCY, async (userId) => {
			const rows = await this.connections.findByUserId(userId).catch((error: unknown) => {
				Logger.warn({error, user_id: userId.toString()}, 'Failed to load user connections for Rich Presence');
				return [] as Array<UserConnectionRow>;
			});
			return {userId, rows};
		});

		const twitchTargets: Array<ActiveConnectionTarget> = [];
		const steamTargets: Array<ActiveConnectionTarget> = [];
		const spotifyTargets: Array<ActiveConnectionTarget> = [];
		const activitiesByUser = new Map<string, Array<GatewayActivity>>();
		const userIdByKey = new Map<string, UserID>();

		for (const {userId, rows} of userConnections) {
			const key = userId.toString();
			userIdByKey.set(key, userId);
			activitiesByUser.set(key, []);
			for (const connection of rows) {
				if (!connection.verified || connection.connection_type !== ConnectionTypes.OAUTH) continue;
				if ((connection.visibility_flags & ConnectionVisibilityFlags.HIDE_ACTIVITY) !== 0) continue;
				const available = findAvailableConnectionProvider(connection.identifier, providers);
				if (!available) continue;
				const {provider} = available.entry;
				const target: ActiveConnectionTarget = {
					userId,
					providerId: provider.id,
					provider,
					subject: available.parsed.subject,
					connection,
				};
				if (provider.kind === 'steam') {
					steamTargets.push(target);
				} else if (provider.id === 'twitch') {
					twitchTargets.push(target);
				} else if (provider.id === 'spotify' && connection.oauth_grant_id) {
					spotifyTargets.push(target);
				}
			}
		}

		const [twitchActivities, steamActivities, spotifyActivities] = await Promise.all([
			this.pollTwitch(twitchTargets),
			Promise.all(
				Array.from(Map.groupBy(steamTargets, (target) => target.provider).entries(), ([provider, targets]) =>
					this.pollSteam(provider, targets),
				),
			).then((groups) => groups.flat()),
			this.pollSpotify(spotifyTargets),
		]);

		for (const [key, activity] of twitchActivities) {
			activitiesByUser.get(key)?.push(activity);
		}
		for (const [key, activity] of steamActivities) {
			activitiesByUser.get(key)?.push(activity);
		}
		for (const [key, activity] of spotifyActivities) {
			activitiesByUser.get(key)?.push(activity);
		}

		const toPush: Array<{userId: UserID; key: string; activities: Array<GatewayActivity>}> = [];
		for (const [key, list] of activitiesByUser) {
			const sorted = sortActivities(list);
			const previous = this.lastSent.get(key);
			if (!forcePush && previous === undefined && sorted.length === 0) {
				this.lastSent.set(key, sorted);
				continue;
			}
			if (!forcePush && areGatewayActivitiesEquivalent(previous, sorted)) {
				continue;
			}
			const userId = userIdByKey.get(key);
			if (userId) {
				toPush.push({userId, key, activities: sorted});
			}
		}

		await mapWithConcurrency(toPush, PUSH_CONCURRENCY, async ({userId, key, activities}) => {
			try {
				await this.gateway.setPresenceActivities(userId, activities);
				this.lastSent.set(key, activities);
			} catch (error) {
				Logger.warn({error, user_id: key}, 'Failed to push Rich Presence activities to gateway');
			}
		});

		if (!forcePush && this.onGames && steamActivities.length) {
			const games = new Map<UserID, GatewayActivity>();
			for (const [key, activity] of steamActivities) {
				const id = userIdByKey.get(key);
				if (id && !games.has(id)) games.set(id, activity);
			}
			await this.onGames(games).catch((error: unknown) => Logger.warn({error}, 'Quest sampling failed'));
		}
		return toPush.length;
	}

	private async getTwitchAppAccessToken(
		provider: StoredConnectionProvider,
		forceRefresh = false,
	): Promise<string | null> {
		if (
			!forceRefresh &&
			this.twitchAppToken &&
			this.twitchAppToken.clientId === provider.client_id &&
			this.twitchAppToken.expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS
		) {
			return this.twitchAppToken.accessToken;
		}
		try {
			const tokens = await requestClientCredentialsToken({
				tokenUrl: provider.token_url ?? TWITCH_DEFAULT_TOKEN_URL,
				clientId: provider.client_id,
				clientSecret: provider.client_secret,
				authMethods: ['client_secret_post'],
			});
			if (!tokens.access_token) return null;
			this.twitchAppToken = {
				accessToken: tokens.access_token,
				expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
				clientId: provider.client_id,
			};
			return tokens.access_token;
		} catch (error) {
			Logger.warn({error}, 'Failed to fetch Twitch App Access Token for Rich Presence');
			return null;
		}
	}

	private async pollTwitch(targets: ReadonlyArray<ActiveConnectionTarget>): Promise<Array<[string, GatewayActivity]>> {
		if (targets.length === 0) return [];
		const provider = targets[0]!.provider;
		let token = await this.getTwitchAppAccessToken(provider);
		if (!token) return [];

		const targetsBySubject = new Map<string, Array<ActiveConnectionTarget>>();
		for (const target of targets) {
			const existing = targetsBySubject.get(target.subject);
			if (existing) existing.push(target);
			else targetsBySubject.set(target.subject, [target]);
		}

		const results: Array<[string, GatewayActivity]> = [];
		const batches = chunkArray(Array.from(targetsBySubject.keys()), BATCH_LIMIT);
		for (const batch of batches) {
			const url = new URL(TWITCH_STREAMS_URL);
			for (const twitchUserId of batch) {
				url.searchParams.append('user_id', twitchUserId);
			}
			let resp = await sendProviderRequest({
				url: url.toString(),
				method: 'GET',
				headers: {
					Authorization: `Bearer ${token}`,
					'Client-Id': provider.client_id,
					Accept: 'application/json',
				},
				timeout: ms('10 seconds'),
				serviceName: 'twitch_rich_presence',
			}).catch((error: unknown) => {
				Logger.warn({error}, 'Twitch streams poll request failed');
				return null;
			});

			if (resp?.status === 401) {
				token = await this.getTwitchAppAccessToken(provider, true);
				if (!token) return results;
				resp = await sendProviderRequest({
					url: url.toString(),
					method: 'GET',
					headers: {
						Authorization: `Bearer ${token}`,
						'Client-Id': provider.client_id,
						Accept: 'application/json',
					},
					timeout: ms('10 seconds'),
					serviceName: 'twitch_rich_presence',
				}).catch(() => null);
			}

			if (!resp || resp.status < 200 || resp.status >= 300) continue;
			const raw = await FetchUtils.streamToStringWithLimit(resp.stream, {
				maxBytes: RESPONSE_MAX_BYTES,
				headers: resp.headers,
				url: url.toString(),
				description: 'Twitch streams response',
			}).catch(() => null);
			if (!raw) continue;
			const parsed = parseJsonRecord(raw);
			const streams = parsed?.['data'];
			if (!Array.isArray(streams)) continue;

			for (const entry of streams) {
				if (!isRecord(entry) || entry['type'] !== 'live') continue;
				const twitchUserId = stringOrNull(entry['user_id']);
				const userLogin = stringOrNull(entry['user_login']);
				if (!twitchUserId || !userLogin) continue;
				const title = stringOrNull(entry['title']);
				const gameName = stringOrNull(entry['game_name']);
				const startedAtRaw = stringOrNull(entry['started_at']);
				const startedAt = startedAtRaw ? Date.parse(startedAtRaw) : Number.NaN;
				const thumbnailTemplate = stringOrNull(entry['thumbnail_url']);
				const thumbnailUrl = thumbnailTemplate
					? thumbnailTemplate.replace('{width}', '320').replace('{height}', '180')
					: null;
				const activity: GatewayActivity = {
					type: ActivityTypes.STREAMING,
					name: 'Twitch',
					provider_id: 'twitch',
					details: title,
					state: gameName,
					album: null,
					url: `https://twitch.tv/${encodeURIComponent(userLogin)}`,
					image_url: proxyImageUrl(thumbnailUrl),
					started_at: Number.isFinite(startedAt) ? startedAt : null,
					ends_at: null,
					viewer_count: numberOrNull(entry['viewer_count']),
				};
				for (const target of targetsBySubject.get(twitchUserId) ?? []) {
					results.push([target.userId.toString(), activity]);
				}
			}
		}
		return results;
	}

	private async pollSteam(
		provider: StoredConnectionProvider,
		targets: ReadonlyArray<ActiveConnectionTarget>,
	): Promise<Array<[string, GatewayActivity]>> {
		if (!provider.client_secret) return [];

		const targetsBySteamId = new Map<string, Array<ActiveConnectionTarget>>();
		for (const target of targets) {
			const existing = targetsBySteamId.get(target.subject);
			if (existing) existing.push(target);
			else targetsBySteamId.set(target.subject, [target]);
		}

		const results: Array<[string, GatewayActivity]> = [];
		const activeGameUsers = new Set<string>();
		const batches = chunkArray(Array.from(targetsBySteamId.keys()), BATCH_LIMIT);
		const summaryEndpoint = provider.userinfo_url ?? STEAM_PLAYER_SUMMARIES_URL;

		for (const batch of batches) {
			const url = new URL(summaryEndpoint);
			url.searchParams.set('key', provider.client_secret);
			url.searchParams.set('steamids', batch.join(','));
			const resp = await sendProviderRequest({
				url: url.toString(),
				method: 'GET',
				headers: {Accept: 'application/json'},
				timeout: ms('10 seconds'),
				serviceName: 'steam_rich_presence',
			}).catch((error: unknown) => {
				Logger.warn({error}, 'Steam player summaries poll failed');
				return null;
			});
			if (!resp || resp.status < 200 || resp.status >= 300) continue;
			const raw = await FetchUtils.streamToStringWithLimit(resp.stream, {
				maxBytes: RESPONSE_MAX_BYTES,
				headers: resp.headers,
				url: url.toString(),
				description: 'Steam player summaries response',
			}).catch(() => null);
			if (!raw) continue;
			const parsed = parseJsonRecord(raw);
			const responseObj = isRecord(parsed?.['response']) ? parsed['response'] : null;
			const players = responseObj?.['players'];
			if (!Array.isArray(players)) continue;

			const now = Date.now();
			for (const player of players) {
				if (!isRecord(player)) continue;
				const steamId = stringOrNull(player['steamid']);
				const gameName = stringOrNull(player['gameextrainfo']);
				if (!steamId || !gameName) continue;
				const gameId = stringOrNull(player['gameid']);
				const validAppId = gameId && /^\d+$/.test(gameId) ? gameId : null;
				const gameKey = validAppId ?? gameName;
				const headerUrl = validAppId
					? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${validAppId}/header.jpg`
					: null;
				const storeUrl = validAppId ? `https://store.steampowered.com/app/${validAppId}` : null;

				for (const target of targetsBySteamId.get(steamId) ?? []) {
					const userKey = target.userId.toString();
					activeGameUsers.add(userKey);
					const existingSession = this.steamSessions.get(userKey);
					let startedAt: number;
					if (existingSession && existingSession.gameKey === gameKey) {
						startedAt = existingSession.startedAt;
					} else {
						startedAt = now;
						this.steamSessions.set(userKey, {gameKey, startedAt});
					}
					results.push([
						userKey,
						{
							type: ActivityTypes.PLAYING,
							name: gameName,
							provider_id: 'steam',
							details: null,
							state: null,
							album: null,
							url: storeUrl,
							image_url: proxyImageUrl(headerUrl),
							started_at: startedAt,
							ends_at: null,
							viewer_count: null,
						},
					]);
				}
			}
		}

		for (const target of targets) {
			const userKey = target.userId.toString();
			if (!activeGameUsers.has(userKey)) {
				this.steamSessions.delete(userKey);
			}
		}

		return results;
	}

	private async pollSpotify(targets: ReadonlyArray<ActiveConnectionTarget>): Promise<Array<[string, GatewayActivity]>> {
		if (targets.length === 0) return [];
		if (Date.now() < this.spotifyRetryUntil) return [];

		const outcomes = await mapWithConcurrency(targets, SPOTIFY_POLL_CONCURRENCY, async (target) => {
			const activity = await this.pollSpotifyForTarget(target);
			return activity ? ([target.userId.toString(), activity] as [string, GatewayActivity]) : null;
		});
		return outcomes.filter((entry): entry is [string, GatewayActivity] => entry !== null);
	}

	private async loadValidSpotifyToken(
		target: ActiveConnectionTarget,
		forceRefresh: boolean,
	): Promise<StoredOAuthTokenSet | null> {
		const grantId = target.connection.oauth_grant_id;
		if (!grantId) return null;
		const owner = {userId: target.userId, grantId};
		const sealed = await this.credentials.getOAuthTokens(owner, target.providerId).catch(() => undefined);
		if (!sealed) return null;
		const tokens = openOAuthTokenSet(sealed);
		if (!tokens) return null;
		if (!forceRefresh && tokens.expires_at > Date.now() + TOKEN_REFRESH_MARGIN_MS) {
			return tokens;
		}
		if (!tokens.refresh_token) return null;
		try {
			const refreshed = await refreshAccessToken(
				{
					tokenUrl: target.provider.token_url ?? SPOTIFY_DEFAULT_TOKEN_URL,
					clientId: target.provider.client_id,
					clientSecret: target.provider.client_secret,
					authMethods: ['client_secret_basic', 'client_secret_post'],
				},
				tokens.refresh_token,
			);
			if (!refreshed.access_token) return null;
			const next: StoredOAuthTokenSet = {
				access_token: refreshed.access_token,
				refresh_token: refreshed.refresh_token ?? tokens.refresh_token,
				expires_at: Date.now() + (refreshed.expires_in ?? 3600) * 1000,
				scope: refreshed.scope ?? tokens.scope,
			};
			await this.credentials
				.upsertOAuthTokens(owner, target.providerId, sealOAuthTokenSet(next), OAUTH_TOKENS_TTL_SECONDS)
				.catch((error: unknown) => {
					Logger.warn({error, user_id: target.userId.toString()}, 'Failed to persist refreshed Spotify OAuth tokens');
				});
			return next;
		} catch (error) {
			if (error instanceof ProviderExchangeError && error.stage === 'token_rejected') {
				Logger.info(
					{user_id: target.userId.toString()},
					'Spotify refresh token was rejected; clearing stored Rich Presence grant',
				);
				await this.credentials.deleteOAuthTokens(owner).catch(() => {});
			} else {
				Logger.warn({error, user_id: target.userId.toString()}, 'Failed to refresh Spotify access token');
			}
			return null;
		}
	}

	private async pollSpotifyForTarget(target: ActiveConnectionTarget): Promise<GatewayActivity | null> {
		if (Date.now() < this.spotifyRetryUntil) return null;
		let tokenSet = await this.loadValidSpotifyToken(target, false);
		if (!tokenSet) return null;

		let resp = await sendProviderRequest({
			url: SPOTIFY_CURRENTLY_PLAYING_URL,
			method: 'GET',
			headers: {
				Authorization: `Bearer ${tokenSet.access_token}`,
				Accept: 'application/json',
			},
			timeout: ms('10 seconds'),
			serviceName: 'spotify_rich_presence',
		}).catch(() => null);

		if (resp?.status === 401) {
			tokenSet = await this.loadValidSpotifyToken(target, true);
			if (!tokenSet) return null;
			resp = await sendProviderRequest({
				url: SPOTIFY_CURRENTLY_PLAYING_URL,
				method: 'GET',
				headers: {
					Authorization: `Bearer ${tokenSet.access_token}`,
					Accept: 'application/json',
				},
				timeout: ms('10 seconds'),
				serviceName: 'spotify_rich_presence',
			}).catch(() => null);
		}

		if (!resp) return null;
		if (resp.status === 429) {
			const retryMs = parseRetryAfterMs(resp.headers.get('retry-after')) ?? ms('30 seconds');
			this.spotifyRetryUntil = Date.now() + retryMs;
			Logger.warn({retry_after_ms: retryMs}, 'Spotify rate limited Rich Presence polling');
			return null;
		}
		if (resp.status === 204 || resp.status < 200 || resp.status >= 300) {
			return null;
		}
		const raw = await FetchUtils.streamToStringWithLimit(resp.stream, {
			maxBytes: RESPONSE_MAX_BYTES,
			headers: resp.headers,
			url: SPOTIFY_CURRENTLY_PLAYING_URL,
			description: 'Spotify currently-playing response',
		}).catch(() => null);
		if (!raw) return null;
		const parsed = parseJsonRecord(raw);
		if (parsed?.['is_playing'] !== true) return null;
		const item = isRecord(parsed['item']) ? parsed['item'] : null;
		if (!item) return null;

		const title = stringOrNull(item['name']);
		if (!title) return null;

		const itemType = stringOrNull(item['type']);
		const progressMs = numberOrNull(parsed['progress_ms']) ?? 0;
		const durationMs = numberOrNull(item['duration_ms']);
		const now = Date.now();
		const startedAt = now - Math.max(0, progressMs);
		const endsAt = durationMs !== null && durationMs > 0 ? startedAt + durationMs : null;

		const externalUrls = isRecord(item['external_urls']) ? item['external_urls'] : null;
		const trackUrl = stringOrNull(externalUrls?.['spotify']);

		let stateText: string | null = null;
		let albumName: string | null = null;
		let imageUrl: string | null = null;

		if (itemType === 'episode') {
			const show = isRecord(item['show']) ? item['show'] : null;
			stateText = stringOrNull(show?.['name']);
			const itemImages = Array.isArray(item['images']) ? item['images'] : [];
			const showImages = Array.isArray(show?.['images']) ? show['images'] : [];
			const firstImage = itemImages[0] ?? showImages[0];
			if (isRecord(firstImage)) {
				imageUrl = stringOrNull(firstImage['url']);
			}
		} else {
			const artists = Array.isArray(item['artists'])
				? item['artists']
						.map((artist) => (isRecord(artist) ? stringOrNull(artist['name']) : null))
						.filter((name): name is string => name !== null)
				: [];
			stateText = artists.length > 0 ? artists.join(', ') : null;
			const album = isRecord(item['album']) ? item['album'] : null;
			albumName = stringOrNull(album?.['name']);
			const albumImages = Array.isArray(album?.['images']) ? album['images'] : [];
			const firstImage = albumImages[0];
			if (isRecord(firstImage)) {
				imageUrl = stringOrNull(firstImage['url']);
			}
		}

		return {
			type: ActivityTypes.LISTENING,
			name: 'Spotify',
			provider_id: 'spotify',
			details: title,
			state: stateText,
			album: albumName,
			url: trackUrl,
			image_url: proxyImageUrl(imageUrl),
			started_at: startedAt,
			ends_at: endsAt,
			viewer_count: null,
		};
	}
}
