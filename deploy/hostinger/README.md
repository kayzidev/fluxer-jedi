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
dans une instance Docker jetable pour vérifier son état. Le job `deploy` publie la même image sous
`production-<arch>` dans GHCR. Un minuteur systemd sur le VPS vérifie ce canal
toutes les deux minutes. Le serveur n’a besoin d’aucune connexion SSH entrante
depuis GitHub Actions.

## Contrat de déploiement

Les mots-clés MUST, MUST NOT, SHOULD, SHOULD NOT et MAY ont le sens du BCP 14
([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) et
[RFC 8174](https://www.rfc-editor.org/rfc/rfc8174)) uniquement en majuscules.

- Le workflow MUST réserver la promotion à la tête de `main`, après validation,
  construction, démarrage et test HTTP de l’image, dans l’environnement GitHub
  `fluxer-production`. Il MUST NOT promouvoir une PR, un build ignoré, un
  lancement avec `skip_deploy=true` ou un build sans `FLUXER_DEPLOY_ENABLED=true`.
- Le tag `production-<arch>` MUST désigner le digest testé. Le VPS MUST vérifier
  le format du digest et la révision OCI de l’image par digest, comparer cette
  révision à `main` et relire le canal avant de déployer. Il MUST NOT installer
  une image depuis `latest-<arch>`, `base-<arch>` ou un tag de commit.
- Un canal absent ou un digest déjà installé MUST laisser le conteneur intact.
  Une erreur réseau MUST empêcher l’installation et le minuteur MUST réessayer
  au cycle suivant. Si le conteneur réel diffère de `current-image`, le service
  MUST s’arrêter pour protéger la dernière sauvegarde saine.
- Le script de déploiement MUST conserver le verrou, le contrôle d’espace
  disque, la sauvegarde et le contrôle de santé avant de marquer l’image active.

## Préparer le VPS

1. Installer Git, Docker Engine, Buildx et Compose v2 sur un hôte systemd.
   Autoriser les connexions HTTPS sortantes vers GitHub et GHCR. Utiliser
   `FLUXER_RUNNER=ubuntu-24.04-arm` si le VPS est ARM64.
2. Installer `compose.yaml` et une copie de `fluxer.env.example` appelée
   `fluxer.env` dans `/opt/fluxer-jedi`, contrôlé par root. Installer `deploy.sh`
   comme `/usr/local/sbin/fluxer-jedi-deploy`, root:root, mode 0755.
3. Ajouter le vhost HTTPS `fluxer.kayzi.fr` au proxy existant, vers
   `127.0.0.1:18080` si le proxy tourne directement sur l'hôte. Si le proxy
   est conteneurisé, adapter la topologie réseau. Autoriser les WebSockets.
   Vérifier la configuration LiveKit et les ports avant d’activer l’audio/vidéo.
4. Le package GHCR public se lit anonymement. Un package privé nécessite
   des droits de lecture sur le VPS dans la configuration Docker de root.
   Le jeton d’écriture du workflow reste sur le runner GitHub.
5. Pour une instance neuve, initialiser la première image validée avec
   `fluxer-jedi-deploy` en passant son digest sur l’entrée standard. Le minuteur
   nécessite un fichier `current-image` déjà créé et un conteneur existant.

## Activer et contrôler les mises à jour

Restreindre l’environnement GitHub `fluxer-production` à `main`. Activer la
variable du dépôt `FLUXER_DEPLOY_ENABLED=true`. Sur le VPS, depuis le dossier
`deploy/hostinger` de la version examinée, installer les fichiers suivants.

```bash
sudo install -o root -g root -m 0755 pull.sh /usr/local/sbin/fluxer-jedi-pull
sudo install -o root -g root -m 0644 fluxer-jedi-pull.service fluxer-jedi-pull.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo /usr/local/sbin/fluxer-jedi-pull --check
sudo systemctl enable --now fluxer-jedi-pull.timer
```

Le job GitHub confirme la publication. Le VPS confirme l’installation dans
son journal. Le premier tag apparaît au prochain build autorisé. Les fichiers
du minuteur sont installés séparément et ne se mettent pas à jour depuis Git.

```bash
systemctl list-timers fluxer-jedi-pull.timer
sudo journalctl -u fluxer-jedi-pull.service -n 30 --no-pager
sudo docker inspect --format '{{.State.Health.Status}} {{index .Config.Labels "org.opencontainers.image.revision"}}' fluxer-jedi-fluxer-1
```

Pour suspendre les récupérations, utiliser `sudo systemctl disable --now
fluxer-jedi-pull.timer`. Cela laisse finir une installation en cours. Désactiver
la variable GitHub empêche seulement les prochaines promotions. Les anciens
secrets SSH du workflow et la commande forcée ne sont plus nécessaires au
nouveau mécanisme. Leur révocation est une opération distincte.

Après le premier run, vérifier le digest réellement lancé, la santé
conteneur, HTTPS et l'assistant d'installation. Le volume du projet Compose
est conservé, et une sauvegarde de la base est prise à chaud avant chaque
remplacement. Elle n'arrête aucun service : les fichiers, l'index de recherche
et les autres données restent dans le volume, repris tel quel par le nouveau
conteneur. Pour une sauvegarde complète, lancer `fluxerd backup` à part, en
heure creuse : elle affiche la page de maintenance le temps de copier les
volumes.

## Mises à jour sans couper les appels

Une mise à jour redémarre tout le conteneur, LiveKit compris. Avant de
redémarrer, `fluxer-jedi-deploy` demande donc au conteneur en place combien de
personnes sont en appel (`fluxerd voice-active`). S'il y en a, il s'arrête avec
le code 75 sans rien changer, et le minuteur réessaie deux minutes plus tard.
La mise à jour s'installe ainsi dans les deux minutes qui suivent la fin du
dernier appel. Le contrôle est refait juste avant le redémarrage. Si le
comptage échoue (LiveKit arrêté, ancienne image sans la commande), la mise à
jour est lancée quand même. Pour forcer une installation manuelle pendant un
appel : `printf '%s\n' "$digest" | sudo /usr/local/sbin/fluxer-jedi-deploy --force`.

Le reste de la coupure dure une vingtaine de secondes. Les clients se
reconnectent seuls, et ceux qui étaient en vocal rejoignent leur salon.

Les scripts installés sur le VPS ne suivent pas Git. Après la fusion d'un
changement de `deploy.sh` ou `pull.sh`, attendre que la nouvelle image soit en
place, puis les réinstaller :

```bash
sudo install -o root -g root -m 0755 deploy.sh /usr/local/sbin/fluxer-jedi-deploy
sudo install -o root -g root -m 0755 pull.sh /usr/local/sbin/fluxer-jedi-pull
sudo /usr/local/sbin/fluxer-jedi-pull --check
sudo docker exec fluxer-jedi-fluxer-1 fluxerd voice-active
```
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
