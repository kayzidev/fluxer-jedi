# AGENTS.md — Fluxer Jedi (`kayzidev/fluxer-jedi`)

Guide de référence pour tout agent IA développant sur ce dépôt.

## 1. Contexte et cadre de développement

- **`kayzidev/fluxer-jedi`** est un **projet indépendant** basé sur Fluxer (licence `AGPL-3.0-or-later`), développé et hébergé en propre sur VPS Hostinger (`fluxer.kayzi.fr`) pour un petit groupe d'amis. Il n'y a plus de synchronisation avec l'amont.
- **Développement 100 % sur ce dépôt** : aucun développement ni PR n'est destiné au dépôt officiel `fluxerapp/fluxer`. Les règles administratives upstream (`fluxer_docs/src/content/docs/contributing.md` : interdiction IA, `feedback.fluxer.com`, DCO/signatures upstream) ne s'appliquent pas ici.
- **Liberté technique** : les agents IA peuvent librement modifier le code applicatif, le frontend, l'API, les services Rust/Go/Gleam, les Dockerfiles et les workflows CI pour répondre aux besoins de Fluxer Jedi et réduire la dette technique.
- **Règle de sécurité production** : `FLUXER_DEPLOY_ENABLED=true` sur `main` → un push sur `main` déclenche un déploiement en prod (~13 min) et, s'il touche le client, une release desktop. Toujours : branche `claude/<sujet>` + PR. **Jamais** de push sur `main`, de merge, de force-push ni de modification de config/déploiement sans accord explicite de Luk.
- **Dépôt public** : aucun secret, IP, identifiant ou donnée perso dans le code, les PR, les commentaires ou les logs. Les secrets vivent dans les secrets GitHub / le `.env` du VPS (jamais commités). Les `.env` du dépôt ne contiennent que des valeurs de dev.
- **Communication** : français, tutoiement, réponses courtes et concrètes. Demander avant toute action risquée (config, déploiement, suppression).
- **Priorités** : 1) sécurité, 2) maintenabilité, 3) nouvelles features.

### Sécurité par défaut
- Permissions **vérifiées côté serveur** (middlewares `LoginRequired`, `StaffOnly`, checks de permission/hiérarchie dans les services) : jamais seulement côté client. Une route qui modifie un état global ou celui d'un autre utilisateur doit avoir un test d'autorisation.
- Valider toute entrée (schémas Zod de `packages/schema`) et tout fichier uploadé (type réel, taille, durée ; cf. `fluxer_api/src/api/soundboard/SoundboardAudio.ts`).
- Dépendances : corriger les alertes `cargo deny` / `govulncheck` / `pnpm audit` plutôt que les ignorer ; toute exception est documentée dans la PR. Exception en cours : go-jose/v3 (GO-2026-6810 à 6813, via Caddy, pas de correctif) allowlistée dans `.github/scripts/govulncheck-allowlist.sh` ; à retirer dès que Caddy publie un correctif.

### Code propre au fork (à garder isolé)
Pour garder les futurs changements lisibles et les patchs sur les fichiers « historiques » minimaux, le code Jedi vit dans des modules dédiés : soundboard (`fluxer_api/src/api/soundboard/`, `fluxer_app/src/features/soundboard/`, `packages/constants/src/SoundboardConstants.ts`), nameplates (`fluxer_api/src/api/instance/nameplates/`, `fluxer_app/src/features/nameplates/`), avatar decorations (`fluxer_api/src/api/instance/AvatarDecoration*.ts`), Discord claim/migrator (`DiscordClaimService`), rich presence, presets de connexions admin, mise à jour desktop (`fluxer_desktop/src/main/JediUpdate*.ts`), déploiement (`deploy/hostinger/`). Une nouvelle feature = un nouveau dossier/module + le moins de branchements possible dans les fichiers existants.

## 2. Carte du monorepo

### Stacks principales

| Stack | Emplacements | Rôle |
| :--- | :--- | :--- |
| **TypeScript / Node 26 / pnpm 11** | `fluxer_api`, `fluxer_app`, `fluxer_desktop`, `fluxer_docs`, `packages/*` (`pnpm-workspace.yaml`) | API HTTP (Hono) + worker, client Web (React 19, MobX, Rspack, Tailwind 4, Lingui), app Desktop Electron, doc Astro/Starlight, 20 packages partagés |
| **Rust 1.98.1 (Edition 2024)** | `Cargo.toml`, `rust-toolchain.toml` | Services backend (`fluxer_users`, `fluxer_messages`, `fluxer_snowflakes`, `fluxer_unfurl`, `fluxer_gifs`, `fluxer_push`, `fluxer_admin`, `fluxer_app_proxy`, `fluxer_media_proxy`) regroupés dans le binaire unifié `fluxer_server` ; crates WASM (`fluxer_app/rust/*`) ; outils `tools/dev` & `tools/ci` |
| **Gleam + Erlang/OTP 28.5 + Rust** | `fluxer_gateway` | Passerelle WebSocket temps réel (+ `bouncer`, `bouncer_proto`, NIF `fluxer_gateway/rust`) |
| **Go 1.27** | `fluxer_native`, `fluxer_rexctl`, `fluxer_stage_relay` | Superviseur `fluxerd` (Caddy + NATS + orchestration de toute l'instance), CLI `rexctl`, relais Stage |
| **Déploiement Hostinger** | `deploy/hostinger/`, `.github/workflows/jedi-hostinger.yml`, `packaging/monolith/Dockerfile` | Image Docker monolithique avec cache GHCR + rebuild incrémental (`patched`), smoke test Docker isolé, push GHCR par digest, récupération du digest de production par le VPS avec sauvegarde pré-déploiement |

### Points d'entrée utiles au quotidien

- **API (`fluxer_api/src/`)** : `AppEntrypoint.ts`, `WorkerEntrypoint.ts`, `MigrateEntrypoint.ts`, modules métier par domaine dans `fluxer_api/src/api/` (`auth`, `channel`, `guild`, `message`, `user`, `voice`, `database`, `migrate`, `middleware`, `openapi`, `worker`, etc.).
- **Web App (`fluxer_app/src/`)** : `index.tsx` / `indexMain.tsx`, architecture par fonctionnalités dans `fluxer_app/src/features/` (`auth`, `channel`, `guild`, `messaging`, `voice`, `theme`, `theme_settings`, `i18n`, `gateway`, `ui`, `user`, etc.).
- **Packages partagés (`packages/`)** : `schema` (contrats Zod + Protobuf/Buf), `openapi`, `voice_engine_v2`, `i18n`, `markdown_parser` (Rust/WASM), `snowflake`, `hono`, `limits`, `errors`, `config`, `constants`, `logger`.
- **Services Rust unifiés (`fluxer_server/`)** : exécute les 8 services Rust en un seul processus dans l'image monolithique (`fluxer_svc` et `fluxer_common` pour le code partagé).

## 3. Conventions obligatoires et pièges CI fréquents

### Formatage & style (`biome.json`, `.editorconfig`)
- **TypeScript / JS / JSON / CSS** : indentation par **tabulations**, largeur max `120`, quotes simples (`'...'`), JSX en doubles quotes, `bracketSpacing: false`, `semicolons: always`, `trailingCommas: all`.
- **Rust** : 4 espaces (max 100). **Gleam** : 2 espaces (max 80). **YAML / Markdown / MDX** : 2 espaces.
- **Tableaux TypeScript** : syntaxe générique obligatoire (`Array<T>`, jamais `T[]`).
- **Ternaires** : pas de ternaires imbriqués (`noNestedTernary: error`).
- **Tailwind** : classes triées (`useTailwindSortedClasses: error`).
- **Licence** : inclure `SPDX-License-Identifier: AGPL-3.0-or-later` sur les nouveaux fichiers sources.

### Règles strictes spécifiques à `fluxer_app`
- **Sécurité Google Translate en JSX** (`tools/lint/no-adjacent-jsx-text.grit` & `eslint.config.mjs`) :
  - Ne jamais placer de texte JSX nu à côté d'un élément frère (envelopper le texte dans un `<span>` ou n'avoir qu'un seul enfant texte).
  - Ne jamais retourner directement un nœud texte conditionnel adjacent à des frères (`react-google-translate/no-conditional-text-nodes-with-siblings`, `no-return-text-nodes`).
  - Ne jamais importer `I18nProvider` directement depuis `@lingui/react` : utiliser `AppI18nProvider` (`@app/features/i18n/components/AppI18nProvider`).
- **CSS logique obligatoire pour RTL** (`tools/lint/no-physical-css.grit`) :
  - Interdit : `margin-left`, `padding-right`, `border-left`, `border-top-left-radius`, `text-align: left`, `left`/`right` (hors centrage `50%` et `safe-area-inset`).
  - Obligatoire : `margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `border-start-start-radius`, `text-align: start`, etc.
- **Thèmes** : vérifier les attributs `data-flx` via `pnpm --filter fluxer_app theming:data-flx:check` (correction auto avec `theming:data-flx:write`).

### Code mort, i18n, schémas et dépendances
- **Zéro code mort** (`knip.json`) : `pnpm knip` rejette tout fichier, export, type ou dépendance inutilisé. Ne jamais laisser d'exports inutilisés.
- **i18n** : après modification de chaînes traduisibles, exécuter `pnpm i18n:compile` et commiter les catalogues générés.
- **OpenAPI / Schémas** : après modification des contrats dans `packages/schema` ou routes API, vérifier `pnpm openapi:generate` / `pnpm openapi:validate` si applicable.
- **Dépendances JS** : centraliser les versions dans le catalogue (`catalog:`) de `pnpm-workspace.yaml` (`strictDepBuilds: true`, `blockExoticSubdeps: true`).
- **Dépendances Rust** : respecter `deny.toml` (`cargo deny --locked check -D warnings`).

### Git et Pull Requests
- Branche `claude/<sujet>` depuis `main` à jour, commits en Conventional Commits.
- **Titres de PR** (`.github/workflows/validate.yaml`) : `type(scope-optionnel): sujet impératif` (`feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, ou `revert: ...`), sujet ≤ 72 caractères.
- Avant d'ouvrir la PR : lancer les vérifs de la section 4 pour les zones touchées, et dire dans la PR lesquelles ont été lancées (et lesquelles ne l'ont pas pu).
- Le merge est fait par Luk ; après merge, `main` se déploie seul.

## 4. Environnement local et vérifications

Environnement complet dans `.devcontainer/` (`pnpm dev:bootstrap` puis `pnpm dev` → `http://localhost:8088`).

Exécuter les vérifications correspondant aux fichiers touchés avant tout commit/PR :

| Zone modifiée | Commandes à exécuter |
| :--- | :--- |
| **TypeScript / React / CSS** | `pnpm lint` (Biome + ESLint + `data-flx`), `pnpm typecheck`, `pnpm test` (ou `pnpm --filter <pkg> test`), `pnpm knip` |
| **Textes i18n** | `pnpm i18n:compile` (vérifier l'absence de drift sur les catalogues générés) |
| **Rust** | `cargo fmt --all -- --check`, `cargo clippy --all-targets --all-features --locked -- -D warnings`, `cargo test --all-features --locked` |
| **Gateway (`fluxer_gateway`)** | `tools/ci/run.sh gateway --step all_checks` |
| **Go (`fluxer_native`, `fluxer_rexctl`, `fluxer_stage_relay`)** | `go vet ./...`, `go test ./...`, `go run golang.org/x/vuln/cmd/govulncheck@v1.9.0 ./...` (dans chaque module ; chemin d'import `github.com/kayzidev/fluxer-jedi/<module>`) |
| **Workflows GitHub** | `actionlint` (config `.github/actionlint.yaml`) |
| **Documentation (`fluxer_docs`)** | `pnpm docs:build` et `cd fluxer_rexctl && go run ./internal/lint/doclinks ..` |
| **Déploiement Hostinger** | `for f in deploy/hostinger/*.sh; do bash -n "$f" || exit 1; done`, `bash deploy/hostinger/test-pull.sh` et `FLUXER_IMAGE=ghcr.io/kayzidev/fluxer-jedi:test docker compose -f deploy/hostinger/compose.yaml config --quiet` |

> **État de la CI** : les runs `Tests` sur `main` doivent être verts ; un job qui reste « pending » ou rouge est un bug à traiter, pas à contourner. Ne jamais désactiver, ignorer ou mettre en `skip` un test pour passer au vert. Les installations lourdes (pnpm, Rust workspace complet, libs desktop) peuvent ne pas tourner hors CI : dans ce cas, le dire dans la PR et s'appuyer sur la CI.

Des skills (`.claude/skills/`) et un agent (`.claude/agents/`) automatisent ces routines : `verif-avant-pr`, `revue-securite`, `release-desktop`.

## 5. Pipeline Docker & déploiement Hostinger (`.github/workflows/jedi-hostinger.yml`)

Le pipeline évite les recompilations monolithiques inutiles :

1. **Planification automatique (`deploy/hostinger/plan-build.sh`)** :
   - **`skip`** : aucun fichier impactant l'image Docker n'a changé (`AGENTS.md`, `README.md`, `fluxer_docs/**`, `deploy/**`, `.github/**`, `.claude/**`, etc.) → aucun build ni redéploiement.
   - **`patched`** : seuls des composants (un changement de `Cargo.toml`/`Cargo.lock` reconstruit `server` + `app`) incrémentaux ont changé depuis `base-<arch>` (`fluxerd`, `gateway`, `api`, `app`, `server`, `share`) → reconstruit uniquement ces composants via `--target patched --build-arg BASE=ghcr.io/kayzidev/fluxer-jedi:base-<arch> --build-arg ONLY=...` en réutilisant le cache `toolchain`.
   - **`full`** : premier build, ou changement de `fluxer_media_proxy/**`, `rust-toolchain.toml`, `packaging/monolith/**`, `packaging/runtime-packages`, `tools/dist/**` (ou `workflow_dispatch` avec `build_mode=full`) → construit l'image complète et rafraîchit `base-<arch>`.
2. **Cache BuildKit dans GHCR** :
   - `buildcache-native-<arch>` met en cache `toolchain` (OpenSSL, Erlang/OTP, Rust, Node, Go, Gleam) et `native` (FFmpeg, libheif, libvips, etc.).
   - `buildcache-runtime-<arch>` met en cache les couches `runtime` (Debian + PostgreSQL 17).
3. **Profil Rust `release-fast` par défaut** :
   - Utilise `PROFILE=release-fast` (`lto = "thin"`, `codegen-units = 16`) au lieu de `release` (`lto = "fat"`, `codegen-units = 1`), surchargeable via `FLUXER_BUILD_PROFILE` ou `workflow_dispatch`.
4. **Validation avant mise en production** :
   - Toute image (`full` ou `patched`) est démarrée dans un `docker compose` jetable et vérifiée en HTTP (`fluxer.kayzi.fr`) avant push GHCR (`sha-<commit>`, `latest-<arch>`, `base-<arch>`) puis promotion du digest testé sous `production-<arch>`. Le minuteur `fluxer-jedi-pull.timer` du VPS vérifie ce canal toutes les deux minutes et déploie par digest avec sauvegarde pré-déploiement. La réussite du job GitHub confirme la promotion. Vérifier la révision du conteneur pour confirmer l’activation.

## 6. Client desktop et mises à jour (`.github/workflows/jedi-desktop.yml`)

- Chaque merge sur `main` touchant `fluxer_app/**`, `fluxer_desktop/**`, `packages/**` ou `pnpm-lock.yaml` construit Windows + Linux et publie une **GitHub Release** (`desktop-<date>-<heure>`, version CalVer `YYYY.MDD.N°run`). `workflow_dispatch` permet un build manuel (`publish_release` pour publier).
- Les builds sont en `FLUXER_OFFLINE=1` : l'updater upstream est coupé et le client lit `releases/latest/download/` de ce dépôt (`fluxer_desktop/src/main/JediUpdate*.ts`). Windows : Velopack (`releases.win.json` + `.nupkg`). Linux AppImage : `latest.json` (sha256). rpm / tar.gz / Portable : notification + lien seulement.
- Pas de signature de code (avertissement SmartScreen attendu). Aucun secret requis par ce workflow.
- Ne jamais casser le format des feeds (`releases.win.json`, `latest.json`) : les clients déjà installés ne se mettraient plus à jour.
