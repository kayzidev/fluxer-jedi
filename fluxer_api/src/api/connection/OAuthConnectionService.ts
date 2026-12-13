// SPDX-License-Identifier: AGPL-3.0-or-later

import {createHash, randomBytes, randomUUID} from 'node:crypto';
import type {ApiContext} from '@app/api/ApiContext';
import {
	discoveredHttpsUrl,
	exchangeAuthorizationCode,
	fetchUserInfo,
	type ProviderTokens,
	resolveOidcDiscovery,
	verifyIdToken,
} from '@app/api/auth/services/OidcClient';
import {acceptedIssuers, sendProviderRequest} from '@app/api/auth/services/SsoUtils';
import type {UserID} from '@app/api/BrandedTypes';
import {ConnectionCredentialRepository} from '@app/api/connection/ConnectionCredentialRepository';
import {
	buildOAuthConnectionIdentifier,
	type ConnectionProviderEntry,
	connectionCallbackUrl,
	normalizeConnectionAccountName,
	normalizeConnectionSubject,
	readJsonPath,
	STEAM_OPENID_URL,
	STEAM_PLAYER_SUMMARIES_URL,
	type StoredConnectionProvider,
} from '@app/api/connection/ConnectionProviders';
import type {ConnectionService} from '@app/api/connection/ConnectionService';
import {ConnectionAlreadyExistsError} from '@app/api/connection/errors/ConnectionAlreadyExistsError';
import {ConnectionLimitReachedError} from '@app/api/connection/errors/ConnectionLimitReachedError';
import {UnknownConnectionProviderError} from '@app/api/connection/errors/UnknownConnectionProviderError';
import {sealOAuthTokenSet} from '@app/api/connection/OAuthTokenCrypto';
import type {InstanceConfigRepository} from '@app/api/instance/InstanceConfigRepository';
import {Logger} from '@app/api/Logger';
import {isSignInRefused} from '@app/api/user/UserHelpers';
import * as FetchUtils from '@app/api/utils/FetchUtils';
import {parseJsonRecord} from '@app/api/utils/JsonBoundaryUtils';
import {ServiceUnavailableError} from '@fluxer/errors/src/domains/core/ServiceUnavailableError';
import {ms, seconds} from 'itty-time';

export type OAuthConnectionCallbackReason =
	| 'not_enabled'
	| 'state_invalid'
	| 'denied'
	| 'callback_failed'
	| 'already_connected'
	| 'limit_reached'
	| 'unknown';

export class OAuthConnectionCallbackError extends Error {
	constructor(readonly reason: OAuthConnectionCallbackReason) {
		super(`OAuth connection callback failed: ${reason}`);
		this.name = 'OAuthConnectionCallbackError';
	}
}

interface OAuthConnectionState {
	userId: string;
	sessionIdHash: string;
	providerId: string;
	fingerprint: string;
	codeVerifier: string;
	nonce: string | null;
}

interface ProviderEndpoints {
	authorizationUrl: string;
	tokenUrl: string;
	userInfoUrl: string | null;
	jwksUrl: string | null;
	issuer: string | null;
	authMethods: Array<string> | null;
}

interface ResolvedAccount {
	subject: string;
	name: string;
	tokens?: ProviderTokens;
}

const STATE_TTL_SECONDS = seconds('10 minutes');
const OAUTH_TOKENS_TTL_SECONDS = seconds('180 days');
const STATE_BYTE_LENGTH = 32;
const CODE_VERIFIER_BYTE_LENGTH = 32;
const NONCE_BYTE_LENGTH = 16;
const OAUTH2_USER_MAX_BYTES = 64 * 1024;
const STEAM_OPENID_NS = 'http://specs.openid.net/auth/2.0';
const STEAM_OPENID_IDENTIFIER_SELECT = 'http://specs.openid.net/auth/2.0/identifier_select';
const STEAM_CLAIMED_ID_PATTERN = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
const STEAM_VERIFY_MAX_BYTES = 8 * 1024;
const DEFAULT_NAME_CLAIM = 'preferred_username';
const RESERVED_AUTHORIZATION_PARAMS = [
	'response_type',
	'client_id',
	'redirect_uri',
	'scope',
	'state',
	'code_challenge',
	'code_challenge_method',
	'nonce',
];

function stateCacheKey(state: string): string {
	return `connection-oauth-state:${state}`;
}

function randomToken(byteLength: number): string {
	return randomBytes(byteLength).toString('base64url');
}

function fail(reason: OAuthConnectionCallbackReason): never {
	throw new OAuthConnectionCallbackError(reason);
}

function readName(sources: ReadonlyArray<unknown>, paths: ReadonlyArray<string>): string | undefined {
	for (const path of paths) {
		for (const source of sources) {
			const value = readJsonPath(source, path);
			if (typeof value === 'string' && value.trim().length > 0) return value;
		}
	}
	return undefined;
}

export class OAuthConnectionService {
	private readonly credentials = new ConnectionCredentialRepository();

	constructor(
		private readonly apiContext: ApiContext,
		private readonly instanceConfigRepository: InstanceConfigRepository,
		private readonly connectionService: ConnectionService,
	) {}

	private async findProvider(providerId: string): Promise<ConnectionProviderEntry | null> {
		const entry = (await this.instanceConfigRepository.getConnectionProviderIndex()).get(providerId);
		return entry?.provider.enabled ? entry : null;
	}

	private async resolveEndpoints(provider: StoredConnectionProvider): Promise<ProviderEndpoints | null> {
		if (provider.kind === 'steam') {
			return {
				authorizationUrl: provider.authorization_url ?? STEAM_OPENID_URL,
				tokenUrl: '',
				userInfoUrl: provider.userinfo_url ?? STEAM_PLAYER_SUMMARIES_URL,
				jwksUrl: null,
				issuer: null,
				authMethods: null,
			};
		}
		if (provider.kind === 'oauth2') {
			if (!provider.authorization_url || !provider.token_url || !provider.userinfo_url) return null;
			return {
				authorizationUrl: provider.authorization_url,
				tokenUrl: provider.token_url,
				userInfoUrl: provider.userinfo_url,
				jwksUrl: null,
				issuer: null,
				authMethods: null,
			};
		}
		if (!provider.issuer) return null;
		const discovered = await resolveOidcDiscovery(this.apiContext.services.cache, provider.issuer);
		const authorizationUrl = provider.authorization_url ?? discoveredHttpsUrl(discovered?.authorization_endpoint);
		const tokenUrl = provider.token_url ?? discoveredHttpsUrl(discovered?.token_endpoint);
		const jwksUrl = discoveredHttpsUrl(discovered?.jwks_uri);
		if (!discovered || !authorizationUrl || !tokenUrl || !jwksUrl) return null;
		return {
			authorizationUrl,
			tokenUrl,
			userInfoUrl: provider.userinfo_url ?? discoveredHttpsUrl(discovered.userinfo_endpoint),
			jwksUrl,
			issuer: discovered.issuer,
			authMethods: discovered.token_endpoint_auth_methods_supported ?? null,
		};
	}

	async authorize(userId: UserID, sessionIdHash: Buffer, providerId: string): Promise<string> {
		const entry = await this.findProvider(providerId);
		if (!entry) throw new UnknownConnectionProviderError();
		await this.connectionService.requireAvailableConnectionSlot(userId);
		const {provider} = entry;
		const endpoints = await this.resolveEndpoints(provider);
		if (!endpoints) throw new ServiceUnavailableError();
		const state = randomToken(STATE_BYTE_LENGTH);
		const codeVerifier = randomToken(CODE_VERIFIER_BYTE_LENGTH);
		const nonce = provider.kind === 'oidc' ? randomToken(NONCE_BYTE_LENGTH) : null;
		const payload: OAuthConnectionState = {
			userId: userId.toString(),
			sessionIdHash: sessionIdHash.toString('base64url'),
			providerId: provider.id,
			fingerprint: entry.fingerprint,
			codeVerifier,
			nonce,
		};
		await this.apiContext.services.cache.set(stateCacheKey(state), payload, STATE_TTL_SECONDS);
		if (provider.kind === 'steam') {
			const returnTo = new URL(connectionCallbackUrl(provider.id));
			returnTo.searchParams.set('state', state);
			const url = new URL(endpoints.authorizationUrl);
			url.searchParams.set('openid.ns', STEAM_OPENID_NS);
			url.searchParams.set('openid.mode', 'checkid_setup');
			url.searchParams.set('openid.return_to', returnTo.toString());
			url.searchParams.set('openid.realm', returnTo.origin);
			url.searchParams.set('openid.identity', STEAM_OPENID_IDENTIFIER_SELECT);
			url.searchParams.set('openid.claimed_id', STEAM_OPENID_IDENTIFIER_SELECT);
			return url.toString();
		}
		const url = new URL(endpoints.authorizationUrl);
		for (const key of RESERVED_AUTHORIZATION_PARAMS) url.searchParams.delete(key);
		url.searchParams.set('response_type', 'code');
		url.searchParams.set('client_id', provider.client_id);
		url.searchParams.set('redirect_uri', connectionCallbackUrl(provider.id));
		url.searchParams.set('scope', provider.scope);
		url.searchParams.set('state', state);
		url.searchParams.set('code_challenge', createHash('sha256').update(codeVerifier).digest('base64url'));
		url.searchParams.set('code_challenge_method', 'S256');
		if (nonce) url.searchParams.set('nonce', nonce);
		return url.toString();
	}

	async callback(providerId: string, params: URLSearchParams): Promise<void> {
		const entry = await this.findProvider(providerId);
		if (!entry) fail('not_enabled');
		const stateParam = params.get('state');
		const state = stateParam
			? await this.apiContext.services.cache.getAndDelete<OAuthConnectionState>(stateCacheKey(stateParam))
			: null;
		if (entry.provider.kind === 'steam') {
			const openIdMode = params.get('openid.mode');
			if (openIdMode === 'cancel') fail('denied');
			if (!state || state.providerId !== providerId || state.fingerprint !== entry.fingerprint) fail('state_invalid');
			const userId = await this.requireLinkingUser(state);
			const endpoints = await this.resolveEndpoints(entry.provider);
			if (!endpoints) fail('callback_failed');
			const {subject, name} = await this.resolveSteamAccount(entry.provider, endpoints, params).catch(
				(error: unknown) => {
					if (error instanceof OAuthConnectionCallbackError) throw error;
					Logger.warn({error, provider_id: providerId}, 'Steam OpenID verification failed');
					return fail('callback_failed');
				},
			);
			await this.saveConnection(userId, entry, subject, name);
			return;
		}
		if (params.has('error')) fail('denied');
		if (!state || state.providerId !== providerId || state.fingerprint !== entry.fingerprint) fail('state_invalid');
		const userId = await this.requireLinkingUser(state);
		const endpoints = await this.resolveEndpoints(entry.provider);
		if (!endpoints) fail('callback_failed');
		const issuerParam = params.get('iss');
		if (issuerParam !== null && endpoints.issuer !== null && !acceptedIssuers(endpoints.issuer).includes(issuerParam)) {
			fail('state_invalid');
		}
		const code = params.get('code');
		if (!code) fail('callback_failed');
		const resolved = await this.resolveAccount(entry.provider, endpoints, code, state).catch((error: unknown) => {
			if (error instanceof OAuthConnectionCallbackError) throw error;
			Logger.warn({error, provider_id: providerId}, 'Connection provider exchange failed');
			return fail('callback_failed');
		});
		const grantId = await this.persistOAuthTokens(userId, entry.provider, resolved.tokens);
		try {
			await this.saveConnection(userId, entry, resolved.subject, resolved.name, grantId);
		} catch (error) {
			if (grantId) {
				await this.credentials.deleteOAuthTokens({userId, grantId}).catch((cleanupError: unknown) => {
					Logger.warn({error: cleanupError, provider_id: providerId}, 'Failed to clean up OAuth connection tokens');
				});
			}
			throw error;
		}
	}

	private async saveConnection(
		userId: UserID,
		entry: ConnectionProviderEntry,
		subject: string,
		name: string,
		grantId?: string,
	): Promise<void> {
		try {
			await this.connectionService.createOrUpdateOAuthConnection(
				userId,
				buildOAuthConnectionIdentifier(entry, subject),
				name,
				grantId,
			);
		} catch (error) {
			if (error instanceof ConnectionAlreadyExistsError) fail('already_connected');
			if (error instanceof ConnectionLimitReachedError) fail('limit_reached');
			throw error;
		}
	}

	private async persistOAuthTokens(
		userId: UserID,
		provider: StoredConnectionProvider,
		tokens: ProviderTokens | undefined,
	): Promise<string | undefined> {
		if (!tokens?.access_token || !tokens.refresh_token) {
			return undefined;
		}
		const grantId = randomUUID();
		const expiresAt = Date.now() + (tokens.expires_in ?? 3600) * 1000;
		const sealed = sealOAuthTokenSet({
			access_token: tokens.access_token,
			refresh_token: tokens.refresh_token,
			expires_at: expiresAt,
			scope: tokens.scope ?? provider.scope,
		});
		try {
			await this.credentials.upsertOAuthTokens({userId, grantId}, provider.id, sealed, OAUTH_TOKENS_TTL_SECONDS);
			return grantId;
		} catch (error) {
			Logger.warn({error, provider_id: provider.id}, 'Failed to store OAuth tokens for Rich Presence');
			return undefined;
		}
	}

	private async resolveSteamAccount(
		provider: StoredConnectionProvider,
		endpoints: ProviderEndpoints,
		params: URLSearchParams,
	): Promise<ResolvedAccount> {
		if (params.get('openid.mode') !== 'id_res') fail('callback_failed');
		const returnTo = params.get('openid.return_to');
		const expected = new URL(connectionCallbackUrl(provider.id));
		expected.searchParams.set('state', params.get('state') ?? '');
		if (returnTo !== expected.toString()) fail('state_invalid');
		const claimedId = params.get('openid.claimed_id');
		const steamIdMatch = claimedId ? STEAM_CLAIMED_ID_PATTERN.exec(claimedId) : null;
		const steamId = steamIdMatch?.[1];
		if (!steamId) fail('callback_failed');

		const verifyParams = new URLSearchParams();
		for (const [key, value] of params.entries()) {
			if (key.startsWith('openid.')) {
				verifyParams.set(key, value);
			}
		}
		verifyParams.set('openid.mode', 'check_authentication');
		const verifyResp = await sendProviderRequest({
			url: endpoints.authorizationUrl,
			method: 'POST',
			headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/plain'},
			body: verifyParams,
			timeout: ms('15 seconds'),
			serviceName: 'steam_openid_verify',
		});
		if (verifyResp.status < 200 || verifyResp.status >= 300) fail('callback_failed');
		const verifyBody = await FetchUtils.streamToStringWithLimit(verifyResp.stream, {
			maxBytes: STEAM_VERIFY_MAX_BYTES,
			headers: verifyResp.headers,
			url: endpoints.authorizationUrl,
			description: 'Steam OpenID verification response',
		});
		if (!/^is_valid\s*:\s*true$/m.test(verifyBody)) fail('callback_failed');

		let personaName: string | undefined;
		if (endpoints.userInfoUrl && provider.client_secret) {
			try {
				const summaryUrl = new URL(endpoints.userInfoUrl);
				summaryUrl.searchParams.set('key', provider.client_secret);
				summaryUrl.searchParams.set('steamids', steamId);
				const summaryResp = await sendProviderRequest({
					url: summaryUrl.toString(),
					method: 'GET',
					headers: {Accept: 'application/json'},
					timeout: ms('10 seconds'),
					serviceName: 'steam_player_summary',
				});
				if (summaryResp.status >= 200 && summaryResp.status < 300) {
					const raw = await FetchUtils.streamToStringWithLimit(summaryResp.stream, {
						maxBytes: OAUTH2_USER_MAX_BYTES,
						headers: summaryResp.headers,
						url: summaryUrl.toString(),
						description: 'Steam player summary response',
					});
					const parsed = parseJsonRecord(raw);
					const rawName = parsed ? readJsonPath(parsed, 'response.players.0.personaname') : undefined;
					if (typeof rawName === 'string' && rawName.trim().length > 0) {
						personaName = rawName;
					}
				}
			} catch (error) {
				Logger.warn({error, steam_id: steamId}, 'Failed to fetch Steam persona name, falling back to SteamID');
			}
		}
		return {
			subject: steamId,
			name: normalizeConnectionAccountName(personaName, steamId),
		};
	}

	private async requireLinkingUser(state: OAuthConnectionState): Promise<UserID> {
		const {users} = this.apiContext.services;
		const session = await users.getAuthSessionByToken(Buffer.from(state.sessionIdHash, 'base64url'));
		const user = session?.userId.toString() === state.userId ? await users.findUnique(session.userId) : null;
		if (!user || isSignInRefused(user)) fail('state_invalid');
		return user.id;
	}

	private async resolveAccount(
		provider: StoredConnectionProvider,
		endpoints: ProviderEndpoints,
		code: string,
		state: OAuthConnectionState,
	): Promise<ResolvedAccount> {
		const tokens = await exchangeAuthorizationCode(
			{
				tokenUrl: endpoints.tokenUrl,
				clientId: provider.client_id,
				clientSecret: provider.client_secret,
				authMethods: endpoints.authMethods,
			},
			{code, codeVerifier: state.codeVerifier, redirectUri: connectionCallbackUrl(provider.id)},
		);
		const account =
			provider.kind === 'oidc'
				? await this.resolveOidcAccount(provider, endpoints, tokens, state)
				: await this.resolveOAuth2Account(provider, endpoints, tokens);
		return {...account, tokens};
	}

	private async resolveOidcAccount(
		provider: StoredConnectionProvider,
		endpoints: ProviderEndpoints,
		tokens: ProviderTokens,
		state: OAuthConnectionState,
	): Promise<{subject: string; name: string}> {
		if (!tokens.id_token || !endpoints.jwksUrl || !endpoints.issuer || !state.nonce) fail('callback_failed');
		const claims = await verifyIdToken({
			idToken: tokens.id_token,
			jwksUrl: endpoints.jwksUrl,
			issuer: endpoints.issuer,
			clientId: provider.client_id,
			nonce: state.nonce,
		});
		const subject = normalizeConnectionSubject(claims.sub);
		if (!subject) fail('callback_failed');
		const namePaths = [...new Set([provider.name_claim ?? DEFAULT_NAME_CLAIM, 'name'])];
		let name = readName([claims], namePaths);
		if (name === undefined && endpoints.userInfoUrl && tokens.access_token) {
			const userInfo = await fetchUserInfo(endpoints.userInfoUrl, tokens.access_token);
			if (userInfo['sub'] !== claims.sub) fail('callback_failed');
			name = readName([userInfo], namePaths);
		}
		return {subject, name: normalizeConnectionAccountName(name, subject)};
	}

	private async resolveOAuth2Account(
		provider: StoredConnectionProvider,
		endpoints: ProviderEndpoints,
		tokens: ProviderTokens,
	): Promise<{subject: string; name: string}> {
		if (!tokens.access_token || !endpoints.userInfoUrl || !provider.id_path) fail('callback_failed');
		const user = await fetchUserInfo(endpoints.userInfoUrl, tokens.access_token, {
			headers: {'Client-Id': provider.client_id},
			maxBytes: OAUTH2_USER_MAX_BYTES,
		});
		const subject = normalizeConnectionSubject(readJsonPath(user, provider.id_path));
		if (!subject) fail('callback_failed');
		const name = provider.name_path ? readJsonPath(user, provider.name_path) : undefined;
		return {subject, name: normalizeConnectionAccountName(name, subject)};
	}
}
