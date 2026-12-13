# Fluxer Jedi sur Hostinger

Le workflow **Fluxer Jedi · Hostinger** valide les fichiers dans les PR. Sur
`main`, un job `plan` (`deploy/hostinger/plan-build.sh`) choisit la stratégie de
build minimale :

- **`skip`** : si aucun fichier impactant l'image Docker n'a changé (docs,
  `AGENTS.md`, `deploy/`, workflows CI…), aucun build ni redéploiement n'est
  lancé.
- **`patched`** : si seuls des composants incrémentaux ont changé depuis l'image
  de base `ghcr.io/kayzidev/fluxer-jedi:base-<arch>` (`fluxerd`, `gateway`,
  `api`, `app`, `server`, `share`), seuls ces composants sont recompilés par-dessus
  `base-<arch>` en réutilisant le cache `toolchain` dans GHCR.
- **`full`** : lors du premier build ou lorsque les dépendances natives (hors `Cargo.toml`/`Cargo.lock`, qui ne reconstruisent que `server` + `app`) /
  `packaging/monolith/` / `tools/dist/` changent, l'image complète est construite
  avec les caches BuildKit GHCR (`buildcache-native-<arch>` pour OpenSSL, OTP,
  Rust, Node, Go, Gleam, FFmpeg et libheif ; `buildcache-runtime-<arch>` pour la
  couche Debian/PostgreSQL) puis publiée comme nouvelle `base-<arch>`.

Par défaut, les builds CI utilisent `PROFILE=release-fast` (`lto = "thin"`,
`codegen-units = 16`, surchargeable via `FLUXER_BUILD_PROFILE` ou
`workflow_dispatch`). Avant toute publication dans GHCR, l'image est démarrée
dans une instance Docker jetable pour vérifier son état. Le VPS reçoit uniquement
le digest de cette image. Le déploiement est désactivé tant que la variable de
dépôt `FLUXER_DEPLOY_ENABLED` n'est pas à `true`.

## Préparer le VPS

1. Vérifier l'architecture (x86-64 ou ARM64), l'espace disque, la RAM, les ports
   et le proxy en place. Installer Docker Engine et le plugin Compose v2 si
   nécessaire. Choisir `FLUXER_RUNNER=ubuntu-24.04-arm` si le VPS est ARM64.
2. Installer `compose.yaml` et une copie de `fluxer.env.example` appelée
   `fluxer.env` dans `/opt/fluxer-jedi`, contrôlé par root. Installer
   `deploy.sh` dans `/usr/local/sbin/fluxer-jedi-deploy` et
   `ssh-entrypoint.sh` dans `/usr/local/sbin/fluxer-jedi-ssh`, root:root, mode
   0755. Ne pas donner ce répertoire ou le groupe Docker au compte CI.
3. Ajouter le vhost HTTPS `fluxer.kayzi.fr` au proxy existant, vers
   `127.0.0.1:18080` si le proxy tourne directement sur l'hôte. Si le proxy
   est conteneurisé, adapter la topologie réseau plutôt que d'utiliser
   `127.0.0.1` depuis le proxy. Autoriser les WebSockets. Ne pas remplacer
   le proxy ou ouvrir de ports avant d'avoir vérifié les services en place.
   L'audio/vidéo est désactivé par défaut dans cet exemple : l'activer
   séparément après vérification de la configuration LiveKit et des ports.
4. Le package GHCR peut rester privé. Le pipeline transmet sur SSH un jeton
   GitHub Actions éphémère, limité à la lecture des packages. Docker le reçoit
   sur stdin et n'en conserve pas la configuration après le pull.

## Activer le déploiement

Créer un compte de service SSH dédié `fluxer-deploy`, sans mot de passe
utilisable pour l'authentification, avec un shell autorisant l'exécution de
la commande forcée. Faire installer une **clé dédiée au CI**, distincte de
la clé personnelle. Limiter sa ligne `authorized_keys` :

```text
restrict,command="/usr/local/sbin/fluxer-jedi-ssh" ssh-ed25519 CLE_PUBLIQUE_CI
```

Autoriser seulement la commande sans argument (le digest, validé, arrive sur
stdin). Valider le fichier avec `visudo` :

```sudoers
fluxer-deploy ALL=(root) NOPASSWD: /usr/local/sbin/fluxer-jedi-deploy ""
```

Dans l'environnement GitHub `fluxer-production`, définir les secrets
`FLUXER_DEPLOY_KEY`, `FLUXER_KNOWN_HOSTS`, `FLUXER_SSH_HOST` et
`FLUXER_SSH_PORT` (en tant que secrets et non variables de dépôt, afin qu'ils
soient masqués dans les logs publics GitHub Actions). `FLUXER_KNOWN_HOSTS` est
la ligne de clé publique de l'hôte vérifiée par un canal indépendant (format
`[hôte]:port ssh-ed25519 …` pour un port non standard), pas une confiance
aveugle au premier contact. Restreindre l'environnement à `main`. Dans les
variables du dépôt, définir `FLUXER_DEPLOY_ENABLED=true` seulement une fois
l'accès et le proxy validés.

Après le premier run, vérifier le digest réellement lancé, la santé
conteneur, HTTPS et l'assistant d'installation. Le volume du projet Compose
est conservé, et une sauvegarde locale est prise avant chaque remplacement.
Ces sauvegardes peuvent contenir des secrets, les garder protégées. Le script
refuse de déployer sous 10 Go libres. Après un déploiement réussi, il garde les
2 dernières sauvegardes (3 au plus après des échecs) et les images de la version
active et de la précédente. Il ne restaure jamais une base automatiquement ; si
le nouveau conteneur ne démarre pas, vérifier le schéma et la sauvegarde avant
de restaurer ou relancer une ancienne image.

Sources : [construction Fluxer](https://docs.fluxer.com/operator/build-from-source/),
[reverse proxy](https://docs.fluxer.com/operator/reverse-proxy/) et
[sauvegardes](https://docs.fluxer.com/operator/backups/).

## Décorations d’avatar

La sélection est globale et se fait dans **Paramètres → Mon profil → Décoration
d’avatar**. Les plaques de la liste des membres ont leur propre sélection.

Si vous avez l’autorisation d’héberger les médias Elwey, préparez-les avec Node.

```bash
node deploy/hostinger/prepare-avatar-decorations.mjs /chemin/prive/elwey-avatar-decorations
```

Publiez les fichiers PNG et APNG sous `/avatar-decorations/` sur le domaine de
l’application. Gardez `catalog.json` dans le dossier privé. Il sert de corps JSON
pour `PUT /api/v1/instance/avatar-decorations` avec une session Staff. Cette
requête remplace le catalogue en une fois. Les identifiants sont dérivés des
identifiants source afin de conserver les sélections entre les mises à jour.

## Soundboard : sons jusqu'à 100 Mo

L'envoi d'un son (20 s / 100 Mo max) passe par une requête JSON en base64
(~134 Mo). Si le reverse proxy devant `127.0.0.1:18080` impose une limite de
corps de requête, la relever pour `fluxer.kayzi.fr` (nginx :
`client_max_body_size 150m;`, Caddy : `request_body { max_size 150MB }`) et
prévoir un `proxy_read_timeout`/`proxy_send_timeout` d'au moins 120 s.
