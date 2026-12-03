<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Guide de configuration — Connexions de profil Fluxer Jedi (`fluxer.kayzi.fr`)

Ce document recense les paramètres exacts à renseigner dans **`https://fluxer.kayzi.fr/admin/instance-config` → Profile connections** (jusqu'à **20 fournisseurs** simultanés), calqués sur tous les champs du formulaire Admin Fluxer.

> [!NOTE]
> **Comportement vérifié dans `fluxer_api`** ([`OAuthConnectionService.ts`](../../fluxer_api/src/api/connection/OAuthConnectionService.ts) & [`OidcClient.ts`](../../fluxer_api/src/api/auth/services/OidcClient.ts)) :
> - **Callback URL générée automatiquement** après sauvegarde : `https://fluxer.kayzi.fr/api/connections/oauth/<ID>/callback`
> - Fluxer envoie toujours **PKCE (`S256`)**, le header **`Accept: application/json`**, essaie automatiquement `client_secret_basic` puis `client_secret_post`, et inclut le header **`Client-Id: <client_id>`** sur l'appel `USER URL` (ce qui rend Twitch Helix compatible nativement).
> - Les champs **`ACCOUNT ID PATH`** et **`ACCOUNT NAME PATH`** acceptent des chemins pointés avec index de tableau (ex. `data.0.id`, `items.0.snippet.title`).
> - **`ICON URL`** est chargé via le media proxy Fluxer : utilise des URLs HTTPS stables en PNG (ex. icônes [Simple Icons](https://simpleicons.org/) en PNG ou tes propres PNG hébergés).

---

## 0. Remplissage automatique (recommandé — zéro copier-coller manuel)

Au lieu de remplir les 13 champs un par un dans l'Admin UI :

1. Crée une **Admin API Key** dans `https://fluxer.kayzi.fr/admin` (permissions `instance:config:view` et `instance:config:update`).
2. Copie [`connections.env.example`](./connections.env.example) vers `deploy/hostinger/connections.env` (ignoré par git) et colle uniquement `FLUXER_ADMIN_KEY` + les couples `<PROVIDER>_CLIENT_ID` / `<PROVIDER>_CLIENT_SECRET` que tu veux activer.
3. Lance la synchronisation (toutes les URLs, scopes, paths et templates de profil sont pré-remplis automatiquement et fusionnés avec les providers déjà présents) :

```bash
# Lister tous les presets + leurs Redirect URIs exactes :
node deploy/hostinger/sync-connections.mjs --list

# Simuler avant d'appliquer :
node deploy/hostinger/sync-connections.mjs --env-file deploy/hostinger/connections.env --dry-run

# Envoyer sur https://fluxer.kayzi.fr :
node deploy/hostinger/sync-connections.mjs --env-file deploy/hostinger/connections.env
```

---

## 1. Fournisseurs compatibles directement (OAuth 2.0 / OpenID Connect)

### 1.1 Spotify

- **Portail développeur** : https://developer.spotify.com/dashboard → *Create app* → *Web API*
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/spotify/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `spotify` |
| **NAME** | `Spotify` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `user-read-private` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://accounts.spotify.com/authorize` |
| **TOKEN URL** | `https://accounts.spotify.com/api/token` |
| **USER URL** | `https://api.spotify.com/v1/me` |
| **CLIENT ID** | *(depuis le dashboard Spotify)* |
| **CLIENT SECRET** | *(depuis le dashboard Spotify)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `id` |
| **ACCOUNT NAME PATH** | `display_name` |
| **PROFILE LINK** | `https://open.spotify.com/user/{id}` |
| **ICON URL** | `https://open.spotifycdn.com/cdn/images/icons/Spotify_128.45316d66.png` |

> [!TIP]
> **Points d'attention Spotify** :
> - En mode *Development*, Spotify limite la connexion aux comptes ajoutés dans *User Management* de l'app (jusqu'à 25 utilisateurs) tant qu'une demande *Extended Quota Mode* n'est pas validée.
> - **Préparation Rich Presence** : plus tard, quand on ajoutera le stockage des `refresh_token` et le polling « Écoute actuellement », il faudra étendre `SCOPE` à `user-read-private user-read-currently-playing user-read-playback-state`.

---

### 1.2 Twitch

- **Portail développeur** : https://dev.twitch.tv/console/apps → *Register Your Application* (Catégorie : *Chat Bot* ou *Website Integration*, Client Type : *Confidential*)
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/twitch/callback`

#### Option recommandée (`OAuth 2.0` via API Helix — fonctionne nativement grâce au header `Client-Id`)

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `twitch` |
| **NAME** | `Twitch` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `user:read:email` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://id.twitch.tv/oauth2/authorize` |
| **TOKEN URL** | `https://id.twitch.tv/oauth2/token` |
| **USER URL** | `https://api.twitch.tv/helix/users` |
| **CLIENT ID** | *(depuis Twitch Console)* |
| **CLIENT SECRET** | *(depuis Twitch Console)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `data.0.id` |
| **ACCOUNT NAME PATH** | `data.0.login` *(ou `data.0.display_name` — `login` garantit un lien `twitch.tv/{name}` toujours valide)* |
| **PROFILE LINK** | `https://twitch.tv/{name}` |
| **ICON URL** | `https://www.twitch.tv/apple-touch-icon.png` |

#### Alternative (`OpenID Connect`)

Si tu préfères ne demander aucun scope email : `KIND` = `OpenID Connect`, `ISSUER URL` = `https://id.twitch.tv/oauth2`, `SCOPE` = `openid`, `NAME CLAIM` = `preferred_username`, `PROFILE LINK` = `https://twitch.tv/{name}` *(laisser `AUTHORIZATION URL`, `TOKEN URL`, `USER URL`, `ACCOUNT ID PATH`, `ACCOUNT NAME PATH` vides)*.

---

### 1.3 GitHub

- **Portail développeur** : https://github.com/settings/developers → *OAuth Apps* → *New OAuth App*
- **Authorization callback URL** : `https://fluxer.kayzi.fr/api/connections/oauth/github/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `github` |
| **NAME** | `GitHub` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `read:user` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://github.com/login/oauth/authorize` |
| **TOKEN URL** | `https://github.com/login/oauth/access_token` |
| **USER URL** | `https://api.github.com/user` |
| **CLIENT ID** | *(depuis GitHub OAuth App)* |
| **CLIENT SECRET** | *(depuis GitHub OAuth App)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `id` |
| **ACCOUNT NAME PATH** | `login` |
| **PROFILE LINK** | `https://github.com/{name}` |
| **ICON URL** | `https://github.githubassets.com/apple-touch-icon-114x114.png` |

---

### 1.4 Discord

- **Portail développeur** : https://discord.com/developers/applications → *New Application* → *OAuth2*
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/discord/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `discord` |
| **NAME** | `Discord` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `identify` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://discord.com/oauth2/authorize` |
| **TOKEN URL** | `https://discord.com/api/oauth2/token` |
| **USER URL** | `https://discord.com/api/users/@me` |
| **CLIENT ID** | *(depuis Discord OAuth2)* |
| **CLIENT SECRET** | *(depuis Discord OAuth2)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `id` |
| **ACCOUNT NAME PATH** | `username` |
| **PROFILE LINK** | `https://discord.com/users/{id}` |
| **ICON URL** | `https://cdn.prod.website-files.com/6257adef93867e50d84d30e2/62fddf0fde45a8baedcc7ee5_847541504914fd33810e70a0ea73177e%20(2)-1.png` |

---

### 1.5 YouTube (via Google OAuth 2.0)

- **Portail développeur** : https://console.cloud.google.com/apis/credentials → activer **YouTube Data API v3** → créer des identifiants **OAuth client ID** (*Web application*)
- **Authorized redirect URI** : `https://fluxer.kayzi.fr/api/connections/oauth/youtube/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `youtube` |
| **NAME** | `YouTube` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `https://www.googleapis.com/auth/youtube.readonly` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://accounts.google.com/o/oauth2/v2/auth` |
| **TOKEN URL** | `https://oauth2.googleapis.com/token` |
| **USER URL** | `https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true` |
| **CLIENT ID** | *(depuis Google Cloud Console)* |
| **CLIENT SECRET** | *(depuis Google Cloud Console)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `items.0.id` |
| **ACCOUNT NAME PATH** | `items.0.snippet.title` |
| **PROFILE LINK** | `https://www.youtube.com/channel/{id}` |
| **ICON URL** | `https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png` |

> [!NOTE]
> L'utilisateur doit disposer d'une chaîne YouTube sur son compte Google (sinon `items` est vide). Pour un simple compte Google sans chaîne, utiliser `KIND` = `OpenID Connect`, `ISSUER URL` = `https://accounts.google.com`, `SCOPE` = `openid profile`, `NAME CLAIM` = `name`.

---

### 1.6 Kick

- **Portail développeur** : https://kick.com/settings/developer → *Create App*
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/kick/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `kick` |
| **NAME** | `Kick` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `user:read` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://id.kick.com/oauth/authorize` |
| **TOKEN URL** | `https://id.kick.com/oauth/token` |
| **USER URL** | `https://api.kick.com/public/v1/users` |
| **CLIENT ID** | *(depuis Kick Developer Apps)* |
| **CLIENT SECRET** | *(depuis Kick Developer Apps)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `data.0.user_id` |
| **ACCOUNT NAME PATH** | `data.0.name` |
| **PROFILE LINK** | `https://kick.com/{name}` |
| **ICON URL** | `https://kick.com/apple-icon.png` |

---

### 1.7 Battle.net (Blizzard)

- **Portail développeur** : https://develop.battle.net/access/clients → *Create Client*
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/battlenet/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `battlenet` |
| **NAME** | `Battle.net` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `openid` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://oauth.battle.net/authorize` |
| **TOKEN URL** | `https://oauth.battle.net/token` |
| **USER URL** | `https://oauth.battle.net/oauth/userinfo` |
| **CLIENT ID** | *(depuis Battle.net Developer Portal)* |
| **CLIENT SECRET** | *(depuis Battle.net Developer Portal)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `id` |
| **ACCOUNT NAME PATH** | `battletag` |
| **PROFILE LINK** | *(laisser vide — pas d'URL de profil publique universelle)* |
| **ICON URL** | `https://bnetaccount.akamaized.net/static/images/favicon-96x96.png` |

---

### 1.8 Reddit

- **Portail développeur** : https://www.reddit.com/prefs/apps → *create another app* → type **`web app`**
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/reddit/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `reddit` |
| **NAME** | `Reddit` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `identity` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://www.reddit.com/api/v1/authorize` |
| **TOKEN URL** | `https://www.reddit.com/api/v1/access_token` |
| **USER URL** | `https://oauth.reddit.com/api/v1/me` |
| **CLIENT ID** | *(depuis Reddit Apps)* |
| **CLIENT SECRET** | *(depuis Reddit Apps)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `id` |
| **ACCOUNT NAME PATH** | `name` |
| **PROFILE LINK** | `https://www.reddit.com/user/{name}` |
| **ICON URL** | `https://www.redditstatic.com/desktop2x/img/favicon/apple-icon-180x180.png` |

---

### 1.9 X (Twitter)

- **Portail développeur** : https://developer.x.com/en/portal/dashboard → *User authentication settings* → *OAuth 2.0* → *Web App (Confidential client)*
- **Callback URI / Redirect URL** : `https://fluxer.kayzi.fr/api/connections/oauth/x/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `x` |
| **NAME** | `X` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `users.read tweet.read` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://x.com/i/oauth2/authorize` |
| **TOKEN URL** | `https://api.x.com/2/oauth2/token` |
| **USER URL** | `https://api.x.com/2/users/me` |
| **CLIENT ID** | *(OAuth 2.0 Client ID depuis X Portal)* |
| **CLIENT SECRET** | *(OAuth 2.0 Client Secret depuis X Portal)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `data.id` |
| **ACCOUNT NAME PATH** | `data.username` |
| **PROFILE LINK** | `https://x.com/{name}` |
| **ICON URL** | `https://abs.twimg.com/responsive-web/client-web/icon-ios.77d25eba.png` |

> [!WARNING]
> Le palier gratuit de l'API X impose des quotas stricts sur `GET /2/users/me` (vérifier les limites actives sur ton compte développeur X).

---

### 1.10 Epic Games

- **Portail développeur** : https://dev.epicgames.com/portal → *Product → Epic Account Services → Clients*
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/epic/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `epic` |
| **NAME** | `Epic Games` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `basic_profile` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://www.epicgames.com/id/authorize` |
| **TOKEN URL** | `https://api.epicgames.dev/epic/oauth/v2/token` |
| **USER URL** | `https://api.epicgames.dev/epic/oauth/v2/userInfo` |
| **CLIENT ID** | *(depuis EOS Portal)* |
| **CLIENT SECRET** | *(depuis EOS Portal)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `sub` |
| **ACCOUNT NAME PATH** | `preferred_username` |
| **PROFILE LINK** | *(laisser vide)* |
| **ICON URL** | `https://dev.epicgames.com/cosmos/static/favicons/apple-touch-icon.png` |

> [!NOTE]
> Epic exige une **Brand Review** avant d'autoriser les comptes externes à ton organisation à se connecter.

---

### 1.11 GitLab

- **Portail développeur** : https://gitlab.com/-/user_settings/applications
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/gitlab/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `gitlab` |
| **NAME** | `GitLab` |
| **KIND** | `OpenID Connect` |
| **SCOPE** | `openid profile` |
| **ISSUER URL** | `https://gitlab.com` |
| **AUTHORIZATION URL** | *(laisser vide — auto-découvert)* |
| **TOKEN URL** | *(laisser vide — auto-découvert)* |
| **USER URL** | *(laisser vide — auto-découvert)* |
| **CLIENT ID** | *(Application ID GitLab)* |
| **CLIENT SECRET** | *(Secret GitLab)* |
| **NAME CLAIM** | `preferred_username` |
| **ACCOUNT ID PATH** | *(laisser vide)* |
| **ACCOUNT NAME PATH** | *(laisser vide)* |
| **PROFILE LINK** | `https://gitlab.com/{name}` |
| **ICON URL** | `https://about.gitlab.com/images/ico/favicon-192x192.png` |

---

### 1.12 Patreon

- **Portail développeur** : https://www.patreon.com/portal/registration/register-clients
- **Redirect URI à enregistrer** : `https://fluxer.kayzi.fr/api/connections/oauth/patreon/callback`

| Champ du formulaire | Valeur exacte |
| :--- | :--- |
| **ID** | `patreon` |
| **NAME** | `Patreon` |
| **KIND** | `OAuth 2.0` |
| **SCOPE** | `identity` |
| **ISSUER URL** | *(laisser vide)* |
| **AUTHORIZATION URL** | `https://www.patreon.com/oauth2/authorize` |
| **TOKEN URL** | `https://www.patreon.com/api/oauth2/token` |
| **USER URL** | `https://www.patreon.com/api/oauth2/v2/identity?fields%5Buser%5D=full_name` |
| **CLIENT ID** | *(depuis Patreon Clients)* |
| **CLIENT SECRET** | *(depuis Patreon Clients)* |
| **NAME CLAIM** | *(laisser vide)* |
| **ACCOUNT ID PATH** | `data.id` |
| **ACCOUNT NAME PATH** | `data.attributes.full_name` |
| **PROFILE LINK** | `https://www.patreon.com/user?u={id}` |
| **ICON URL** | `https://c5.patreon.com/external/favicon/rebrand/pwa-192.png?v=af5597c2ef` |

---

### 1.13 Déjà natifs dans Fluxer (sans OAuth à configurer)

- **Bluesky** (`bsky`) — activable dans les paramètres Bluesky de l'instance.
- **Domaine personnel** (`domain`) — vérification DNS / `.well-known` native.

---

## 2. Services Discord qui nécessitent du développement dédié

Ces services **ne peuvent pas** être ajoutés via le formulaire OAuth 2.0 / OIDC standard :

| Service | Pourquoi ça bloque actuellement | Ce qu'il faut développer sur `fluxer-jedi` |
| :--- | :--- | :--- |
| **Steam** | Utilise **OpenID 2.0** (`https://steamcommunity.com/openid/login`), pas OAuth 2.0 ni OIDC. Aucun `access_token` n'est émis ; l'identité `steamid64` est renvoyée signée puis le pseudo se lit via la **Steam Web API**. | Ajouter un connecteur Steam OpenID 2.0 dans `fluxer_api/src/api/connection/` + clé API Steam (`https://steamcommunity.com/dev/apikey`) via `ISteamUser/GetPlayerSummaries/v2`. **Bonus** : cette même API renvoie `gameextrainfo` / `gameid` (jeu en cours) pour la future Rich Presence Steam. |
| **Xbox Live** | L'OAuth Microsoft ne retourne pas le *Gamertag* Xbox directement : il faut enchaîner 2 échanges de jetons propriétaires (`user.auth.xboxlive.com` → `xsts.auth.xboxlive.com`). | Adaptateur dédié dans `fluxer_api` (chaîne MSA → XBL → XSTS). |
| **Riot Games (LoL / Valorant)** | Riot Sign-On (RSO) est bien OIDC (`https://auth.riotgames.com`), mais **strictement réservé aux partenaires approuvés** (impossible de créer un client OAuth public librement). | Alternative communautaire : vérification par Riot ID + icône/code temporaire via Riot API standard (sans RSO). |
| **PlayStation Network (PSN)** | Aucune API OAuth publique officielle ouverte aux instances auto-hébergées. | Pas d'intégration officielle possible sans API partenaire Sony. |

---

## 3. Ce qu'il faut anticiper avant de bâtir la Rich Presence

Aujourd'hui, [`OAuthConnectionService.ts`](../../fluxer_api/src/api/connection/OAuthConnectionService.ts) utilise le jeton OAuth **une seule fois** au moment du lien pour vérifier l'identité, puis ne conserve pas le `refresh_token` pour interroger l'activité en continu.

Pour bâtir une vraie **Rich Presence** ensuite sur `fluxer-jedi`, il faudra :

1. **Spotify (« Écoute en ce moment »)** : sauvegarder `access_token` + `refresh_token` chiffrés (dans [`ConnectionCredentialRepository.ts`](../../fluxer_api/src/api/connection/ConnectionCredentialRepository.ts)), ajouter les scopes `user-read-currently-playing user-read-playback-state`, et poller `GET https://api.spotify.com/v1/me/player/currently-playing`.
2. **Steam (« Joue à… »)** : implémenter le connecteur **Steam OpenID 2.0** + clé Steam Web API, puis poller `GetPlayerSummaries` (par lots jusqu'à 100 SteamIDs en une seule requête) pour lire `gameextrainfo` / `gameid` des membres en ligne.
3. **Twitch / Kick (« En live »)** : utiliser les `id` déjà stockés par la connexion profil pour interroger `/helix/streams` (Twitch) ou `/public/v1/livestreams` (Kick) par lots côté serveur (avec un App Access Token, aucun refresh token utilisateur requis).
4. **Détection locale de jeux (PC)** : côté app Desktop (`fluxer_desktop`) via scan des processus locaux / RPC local (comme Discord RPC).
