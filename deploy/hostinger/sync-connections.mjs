#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Synchronise automatiquement les fournisseurs de connexions de profil Fluxer
// (Spotify, Twitch, GitHub, Discord, YouTube, Kick, Battle.net, Reddit, X, Epic, GitLab, Patreon)
// via l'API Admin existante : PATCH /api/v1/admin/instance/config.

import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const PROVIDER_PRESETS = [
	{
		envPrefix: 'SPOTIFY',
		portal: 'https://developer.spotify.com/dashboard',
		config: {
			id: 'spotify',
			name: 'Spotify',
			kind: 'oauth2',
			scope: 'user-read-private user-read-currently-playing user-read-playback-state',
			issuer: null,
			authorization_url: 'https://accounts.spotify.com/authorize',
			token_url: 'https://accounts.spotify.com/api/token',
			userinfo_url: 'https://api.spotify.com/v1/me',
			name_claim: null,
			id_path: 'id',
			name_path: 'display_name',
			profile_url_template: 'https://open.spotify.com/user/{id}',
			icon_url: 'https://open.spotifycdn.com/cdn/images/icons/Spotify_128.45316d66.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'TWITCH',
		portal: 'https://dev.twitch.tv/console/apps',
		config: {
			id: 'twitch',
			name: 'Twitch',
			kind: 'oauth2',
			scope: 'user:read:email',
			issuer: null,
			authorization_url: 'https://id.twitch.tv/oauth2/authorize',
			token_url: 'https://id.twitch.tv/oauth2/token',
			userinfo_url: 'https://api.twitch.tv/helix/users',
			name_claim: null,
			id_path: 'data.0.id',
			name_path: 'data.0.login',
			profile_url_template: 'https://twitch.tv/{name}',
			icon_url: 'https://www.twitch.tv/apple-touch-icon.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'STEAM',
		portal: 'https://steamcommunity.com/dev/apikey',
		steamApiKeyOnly: true,
		config: {
			id: 'steam',
			name: 'Steam',
			kind: 'steam',
			scope: 'openid',
			issuer: null,
			authorization_url: 'https://steamcommunity.com/openid/login',
			token_url: null,
			userinfo_url: 'https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/',
			name_claim: null,
			id_path: null,
			name_path: null,
			profile_url_template: 'https://steamcommunity.com/profiles/{id}',
			icon_url: 'https://store.steampowered.com/public/shared/images/responsive/share_steam_logo.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'GITHUB',
		portal: 'https://github.com/settings/developers',
		config: {
			id: 'github',
			name: 'GitHub',
			kind: 'oauth2',
			scope: 'read:user',
			issuer: null,
			authorization_url: 'https://github.com/login/oauth/authorize',
			token_url: 'https://github.com/login/oauth/access_token',
			userinfo_url: 'https://api.github.com/user',
			name_claim: null,
			id_path: 'id',
			name_path: 'login',
			profile_url_template: 'https://github.com/{name}',
			icon_url: 'https://github.githubassets.com/apple-touch-icon-114x114.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'DISCORD',
		portal: 'https://discord.com/developers/applications',
		config: {
			id: 'discord',
			name: 'Discord',
			kind: 'oauth2',
			scope: 'identify',
			issuer: null,
			authorization_url: 'https://discord.com/oauth2/authorize',
			token_url: 'https://discord.com/api/oauth2/token',
			userinfo_url: 'https://discord.com/api/users/@me',
			name_claim: null,
			id_path: 'id',
			name_path: 'username',
			profile_url_template: 'https://discord.com/users/{id}',
			icon_url:
				'https://cdn.prod.website-files.com/6257adef93867e50d84d30e2/62fddf0fde45a8baedcc7ee5_847541504914fd33810e70a0ea73177e%20(2)-1.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'YOUTUBE',
		portal: 'https://console.cloud.google.com/apis/credentials',
		config: {
			id: 'youtube',
			name: 'YouTube',
			kind: 'oauth2',
			scope: 'https://www.googleapis.com/auth/youtube.readonly',
			issuer: null,
			authorization_url: 'https://accounts.google.com/o/oauth2/v2/auth',
			token_url: 'https://oauth2.googleapis.com/token',
			userinfo_url: 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
			name_claim: null,
			id_path: 'items.0.id',
			name_path: 'items.0.snippet.title',
			profile_url_template: 'https://www.youtube.com/channel/{id}',
			icon_url: 'https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'KICK',
		portal: 'https://kick.com/settings/developer',
		config: {
			id: 'kick',
			name: 'Kick',
			kind: 'oauth2',
			scope: 'user:read',
			issuer: null,
			authorization_url: 'https://id.kick.com/oauth/authorize',
			token_url: 'https://id.kick.com/oauth/token',
			userinfo_url: 'https://api.kick.com/public/v1/users',
			name_claim: null,
			id_path: 'data.0.user_id',
			name_path: 'data.0.name',
			profile_url_template: 'https://kick.com/{name}',
			icon_url: 'https://kick.com/apple-icon.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'BATTLENET',
		portal: 'https://develop.battle.net/access/clients',
		config: {
			id: 'battlenet',
			name: 'Battle.net',
			kind: 'oauth2',
			scope: 'openid',
			issuer: null,
			authorization_url: 'https://oauth.battle.net/authorize',
			token_url: 'https://oauth.battle.net/token',
			userinfo_url: 'https://oauth.battle.net/oauth/userinfo',
			name_claim: null,
			id_path: 'id',
			name_path: 'battletag',
			profile_url_template: null,
			icon_url: 'https://bnetaccount.akamaized.net/static/images/favicon-96x96.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'REDDIT',
		portal: 'https://www.reddit.com/prefs/apps',
		config: {
			id: 'reddit',
			name: 'Reddit',
			kind: 'oauth2',
			scope: 'identity',
			issuer: null,
			authorization_url: 'https://www.reddit.com/api/v1/authorize',
			token_url: 'https://www.reddit.com/api/v1/access_token',
			userinfo_url: 'https://oauth.reddit.com/api/v1/me',
			name_claim: null,
			id_path: 'id',
			name_path: 'name',
			profile_url_template: 'https://www.reddit.com/user/{name}',
			icon_url: 'https://www.redditstatic.com/desktop2x/img/favicon/apple-icon-180x180.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'X',
		portal: 'https://developer.x.com/en/portal/dashboard',
		config: {
			id: 'x',
			name: 'X',
			kind: 'oauth2',
			scope: 'users.read tweet.read',
			issuer: null,
			authorization_url: 'https://x.com/i/oauth2/authorize',
			token_url: 'https://api.x.com/2/oauth2/token',
			userinfo_url: 'https://api.x.com/2/users/me',
			name_claim: null,
			id_path: 'data.id',
			name_path: 'data.username',
			profile_url_template: 'https://x.com/{name}',
			icon_url: 'https://abs.twimg.com/responsive-web/client-web/icon-ios.77d25eba.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'EPIC',
		portal: 'https://dev.epicgames.com/portal',
		config: {
			id: 'epic',
			name: 'Epic Games',
			kind: 'oauth2',
			scope: 'basic_profile',
			issuer: null,
			authorization_url: 'https://www.epicgames.com/id/authorize',
			token_url: 'https://api.epicgames.dev/epic/oauth/v2/token',
			userinfo_url: 'https://api.epicgames.dev/epic/oauth/v2/userInfo',
			name_claim: null,
			id_path: 'sub',
			name_path: 'preferred_username',
			profile_url_template: null,
			icon_url: 'https://dev.epicgames.com/cosmos/static/favicons/apple-touch-icon.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'GITLAB',
		portal: 'https://gitlab.com/-/user_settings/applications',
		config: {
			id: 'gitlab',
			name: 'GitLab',
			kind: 'oidc',
			scope: 'openid profile',
			issuer: 'https://gitlab.com',
			authorization_url: null,
			token_url: null,
			userinfo_url: null,
			name_claim: 'preferred_username',
			id_path: null,
			name_path: null,
			profile_url_template: 'https://gitlab.com/{name}',
			icon_url: 'https://about.gitlab.com/images/ico/favicon-192x192.png',
			enabled: true,
		},
	},
	{
		envPrefix: 'PATREON',
		portal: 'https://www.patreon.com/portal/registration/register-clients',
		config: {
			id: 'patreon',
			name: 'Patreon',
			kind: 'oauth2',
			scope: 'identity',
			issuer: null,
			authorization_url: 'https://www.patreon.com/oauth2/authorize',
			token_url: 'https://www.patreon.com/api/oauth2/token',
			userinfo_url: 'https://www.patreon.com/api/oauth2/v2/identity?fields%5Buser%5D=full_name',
			name_claim: null,
			id_path: 'data.id',
			name_path: 'data.attributes.full_name',
			profile_url_template: 'https://www.patreon.com/user?u={id}',
			icon_url: 'https://c5.patreon.com/external/favicon/rebrand/pwa-192.png?v=af5597c2ef',
			enabled: true,
		},
	},
];

function printUsage() {
	console.log(`
Fluxer Jedi — Synchronisation automatique des Profile connections

Usage :
  node deploy/hostinger/sync-connections.mjs --list [--url https://fluxer.kayzi.fr]
  node deploy/hostinger/sync-connections.mjs --env-file deploy/hostinger/connections.env [--dry-run]

Options :
  --list                Affiche tous les presets supportés + leurs Redirect URIs exactes
  --env-file <fichier>  Charge un fichier .env contenant FLUXER_ADMIN_KEY et <PROVIDER>_CLIENT_ID/SECRET
  --url <url>           URL publique de l'instance (défaut : FLUXER_URL ou https://fluxer.kayzi.fr)
  --admin-key <clé>     Clé Admin API (sinon env FLUXER_ADMIN_KEY)
  --dry-run             Affiche la configuration qui serait envoyée sans modifier l'instance
  --replace             Remplace tous les providers existants au lieu de fusionner par ID
`);
}

function parseArgs(argv) {
	const flags = {};
	for (let i = 2; i < argv.length; i++) {
		const token = argv[i];
		if (!token.startsWith('--')) continue;
		const eq = token.indexOf('=');
		if (eq !== -1) {
			flags[token.slice(2, eq)] = token.slice(eq + 1);
			continue;
		}
		const key = token.slice(2);
		const next = argv[i + 1];
		if (next !== undefined && !next.startsWith('--')) {
			flags[key] = next;
			i += 1;
		} else {
			flags[key] = true;
		}
	}
	return flags;
}

async function parseEnvFile(filePath) {
	const resolved = resolve(filePath);
	if (!existsSync(resolved)) {
		throw new Error(`Fichier introuvable : ${resolved}`);
	}
	const raw = await readFile(resolved, 'utf8');
	const parsed = {};
	for (const line of raw.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const idx = trimmed.indexOf('=');
		if (idx === -1) continue;
		const key = trimmed.slice(0, idx).trim();
		let value = trimmed.slice(idx + 1).trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		if (value.length > 0) {
			parsed[key] = value;
		}
	}
	return parsed;
}

function callbackUrlFor(baseUrl, providerId) {
	return `${baseUrl.replace(/\/+$/, '')}/api/connections/oauth/${providerId}/callback`;
}

function toExistingUpdateEntry(existing) {
	return {
		id: existing.id,
		name: existing.name,
		enabled: existing.enabled,
		kind: existing.kind,
		issuer: existing.issuer ?? null,
		authorization_url: existing.authorization_url ?? null,
		token_url: existing.token_url ?? null,
		userinfo_url: existing.userinfo_url ?? null,
		client_id: existing.client_id,
		scope: existing.scope,
		name_claim: existing.name_claim ?? null,
		id_path: existing.id_path ?? null,
		name_path: existing.name_path ?? null,
		profile_url_template: existing.profile_url_template ?? null,
		icon_url: existing.icon_url ?? null,
	};
}

async function main() {
	const flags = parseArgs(process.argv);
	if (flags.help) {
		printUsage();
		return;
	}

	const fileEnv = typeof flags['env-file'] === 'string' ? await parseEnvFile(flags['env-file']) : {};
	const env = {...fileEnv, ...process.env};
	const baseUrl = (typeof flags.url === 'string' ? flags.url : env.FLUXER_URL || 'https://fluxer.kayzi.fr').replace(
		/\/+$/,
		'',
	);

	if (flags.list) {
		console.log(`Presets disponibles pour ${baseUrl} :\n`);
		for (const preset of PROVIDER_PRESETS) {
			console.log(`- ${preset.config.name} (${preset.config.id})`);
			console.log(`  Portail      : ${preset.portal}`);
			console.log(`  Redirect URI : ${callbackUrlFor(baseUrl, preset.config.id)}`);
			const vars = preset.steamApiKeyOnly
				? `${preset.envPrefix}_API_KEY`
				: `${preset.envPrefix}_CLIENT_ID / ${preset.envPrefix}_CLIENT_SECRET`;
			console.log(`  Variables    : ${vars}`);
		}
		return;
	}

	const selectedProviders = [];
	for (const preset of PROVIDER_PRESETS) {
		const clientId = preset.steamApiKeyOnly
			? env[`${preset.envPrefix}_API_KEY`] || env[`${preset.envPrefix}_CLIENT_SECRET`]
				? 'steam'
				: ''
			: env[`${preset.envPrefix}_CLIENT_ID`];
		const clientSecret = preset.steamApiKeyOnly
			? env[`${preset.envPrefix}_API_KEY`] || env[`${preset.envPrefix}_CLIENT_SECRET`]
			: env[`${preset.envPrefix}_CLIENT_SECRET`];
		if (!clientId) continue;
		const iconOverride = env[`${preset.envPrefix}_ICON_URL`] || preset.config.icon_url;
		const scopeOverride = env[`${preset.envPrefix}_SCOPE`] || preset.config.scope;
		selectedProviders.push({
			...preset.config,
			client_id: clientId,
			...(clientSecret ? {client_secret: clientSecret} : {}),
			scope: scopeOverride,
			icon_url: iconOverride,
		});
	}

	if (selectedProviders.length === 0) {
		console.error(
			'Aucun provider configuré. Renseigne au moins un <PROVIDER>_CLIENT_ID et <PROVIDER>_CLIENT_SECRET (voir deploy/hostinger/connections.env.example).',
		);
		process.exitCode = 1;
		return;
	}

	if (flags['dry-run']) {
		const redacted = selectedProviders.map((p) => ({
			...p,
			...(p.client_secret ? {client_secret: '***redacted***'} : {}),
		}));
		console.log(JSON.stringify({integrations: {connection_providers: redacted}}, null, 2));
		console.log('\nRedirect URIs à enregistrer côté providers :');
		for (const p of selectedProviders) {
			console.log(`- ${p.name}: ${callbackUrlFor(baseUrl, p.id)}`);
		}
		return;
	}

	const adminKey = typeof flags['admin-key'] === 'string' ? flags['admin-key'] : env.FLUXER_ADMIN_KEY;
	if (!adminKey) {
		console.error(
			'Erreur : FLUXER_ADMIN_KEY (ou --admin-key) requis. Crée une Admin API Key dans https://fluxer.kayzi.fr/admin avec instance:config:view et instance:config:update.',
		);
		process.exitCode = 1;
		return;
	}

	const headers = {
		Authorization: `Admin ${adminKey}`,
		'Content-Type': 'application/json',
		'User-Agent': 'FluxerJediConnectionSync/1.0',
	};
	const configEndpoint = `${baseUrl}/api/v1/admin/instance/config`;

	let finalList = selectedProviders;
	if (!flags.replace) {
		const getRes = await fetch(configEndpoint, {headers});
		if (!getRes.ok) {
			throw new Error(`GET ${configEndpoint} a échoué (${getRes.status}): ${await getRes.text()}`);
		}
		const currentConfig = await getRes.json();
		const existing = currentConfig?.integrations?.connection_providers ?? [];
		const merged = new Map();
		for (const item of existing) {
			merged.set(item.id, toExistingUpdateEntry(item));
		}
		for (const item of selectedProviders) {
			merged.set(item.id, item);
		}
		finalList = Array.from(merged.values());
	}

	const patchRes = await fetch(configEndpoint, {
		method: 'PATCH',
		headers,
		body: JSON.stringify({
			integrations: {
				connection_providers: finalList,
			},
		}),
	});
	if (!patchRes.ok) {
		throw new Error(`PATCH ${configEndpoint} a échoué (${patchRes.status}): ${await patchRes.text()}`);
	}

	const updated = await patchRes.json();
	const saved = updated?.integrations?.connection_providers ?? [];
	console.log(`OK ! ${saved.length} fournisseur(s) enregistré(s) sur ${baseUrl} :\n`);
	for (const p of saved) {
		console.log(`- ${p.name} (${p.id}) → Redirect URI : ${p.callback_url}`);
	}
}

main().catch((error) => {
	console.error('[sync-connections] Erreur :', error.message || error);
	process.exitCode = 1;
});
