# Migration Hostinger → OVH

Runbook de migration de `fluxer.kayzi.fr` du VPS Hostinger (`vps-kayzi`) vers le VPS OVH.
Stratégie choisie : **coupure courte (~15-30 min)**, backup final cohérent, restore sur OVH, bascule DNS.

> Règles : aucun secret dans ce dépôt public (noms seulement). Rien ne s'exécute sans « go » explicite de Luk.
> Chaque étape irréversible (coupure, bascule DNS) a un **point d'arrêt** : on demande confirmation avant.

## 1. Inventaire (depuis `deploy/hostinger`)

| Élément | Détail |
|---|---|
| Service | 1 conteneur `fluxer` (compose projet `fluxer-jedi`), PostgreSQL embarqué |
| Image | `ghcr.io/kayzidev/fluxer-jedi@sha256:…` (digest dans `/opt/fluxer-jedi/current-image`) |
| Données | volume Docker `data` monté sur `/var/lib/fluxer` (base, uploads) |
| Config | `/opt/fluxer-jedi/fluxer.env` : `FLUXER_DOMAIN`, `FLUXER_EDGE_MODE`, `FLUXER_LIVEKIT_ENABLED`, `FLUXER_BACKUP_SCHEDULE`, `FLUXER_BACKUP_KEEP` (noms seulement) |
| Port | `127.0.0.1:18080` → reverse proxy HTTPS (WebSockets requis) |
| Voix/vidéo | LiveKit désactivé par défaut ; si activé en prod : ports UDP/TCP LiveKit à ouvrir (à confirmer) |
| Déploiement | workflow `jedi-hostinger.yml`, job deploy → SSH forcé `fluxer-jedi-ssh` → `fluxer-jedi-deploy` |
| Secrets GitHub (env `fluxer-production`) | `FLUXER_DEPLOY_KEY`, `FLUXER_KNOWN_HOSTS`, `FLUXER_SSH_HOST`, `FLUXER_SSH_PORT` ; variable `FLUXER_DEPLOY_ENABLED` |
| Sauvegardes | `fluxerd backup` ; pré-déploiement dans `/opt/fluxer-jedi/backups/` |

## 2. Informations à confirmer par Luk

Specs OVH (CPU/RAM/disque/OS/arch), taille du volume `data`, LiveKit actif ou non, hébergeur DNS et TTL actuel, reverse proxy utilisé. L'architecture OVH doit égaler celle de l'image (x86-64 vs ARM64) sinon changer `FLUXER_RUNNER`.

## 3. Plan par étapes

### J-7 à J-1 : préparation (aucune coupure)
1. **OVH** : OS Ubuntu 24.04 LTS, pare-feu (22, 80, 443 + ports LiveKit si besoin), mises à jour, Docker Engine + Compose v2, swap si RAM < 4 Go. Dimensionnement : au moins ≥ Hostinger actuel, disque ≥ 2× taille du volume `data` + backups.
2. Installer comme sur Hostinger (`deploy/hostinger/README.md`) : `/opt/fluxer-jedi`, `compose.yaml`, `deploy.sh`, `ssh-entrypoint.sh`, utilisateur `fluxer-deploy`, sudoers. Script : `deploy/migration/prepare-target.sh`.
3. Reverse proxy + certificat TLS : obtenir le certificat via DNS-01 (ou test sur un sous-domaine) pour ne pas dépendre de la bascule.
4. **Réduire le TTL DNS** de `fluxer.kayzi.fr` à 300 s, 48 h avant la bascule.
5. Générer une **nouvelle clé SSH CI dédiée à OVH** (Luk la génère, je ne vois jamais la clé privée) ; vérifier l'empreinte de l'hôte par un canal indépendant (console OVH).

### J-3 : répétition à blanc
`deploy/migration/rehearsal.sh` : backup à chaud sur Hostinger (`fluxerd backup --out -`), transfert, `fluxerd restore --check` puis restore sur OVH sur un port/hostname de test. Mesurer durées (backup, transfert, restore) → fenêtre de coupure réelle. Ne pas ouvrir la prod OVH au public. Détruire ensuite les données de test.

### Jour J : bascule (fenêtre estimée 15-30 min, à recaler sur la répétition)
1. Vérifier : TTL propagé, répétition OK, backup récent hors serveur, `FLUXER_DEPLOY_ENABLED` passé à `false` (plus de déploiement pendant la migration).
2. ⛔ **POINT D'ARRÊT 1 — go de Luk pour la coupure.**
3. `deploy/migration/cutover.sh` : arrêt de Fluxer sur Hostinger → backup final → copie (rsync/scp, checksum sha256) → restore sur OVH → démarrage avec le digest identique.
4. Vérifs sur OVH avant DNS (`curl --resolve fluxer.kayzi.fr:443:<IP_OVH>`) : santé `fluxerd health`, login, historique des messages, uploads/avatars, WebSocket, voix si activée.
5. ⛔ **POINT D'ARRÊT 2 — go de Luk pour la bascule DNS.**
6. Luk (ou moi avec son accord) change l'enregistrement A/AAAA vers l'IP OVH.
7. Mettre à jour GitHub (section 4), remettre `FLUXER_DEPLOY_ENABLED=true`, lancer un déploiement à blanc (workflow_dispatch) pour valider le pipeline.

### Après : vérifications (J à J+2)
`deploy/migration/verify.sh <domaine>` (HTTPS, certificat, WebSocket, santé). Surveiller logs, disque, backups planifiés sur OVH. Hostinger reste **arrêté mais intact** pendant ≥ 7 jours ; ne supprimer qu'avec l'accord de Luk.

### Plan de retour arrière
- Avant bascule DNS : relancer `docker compose up -d` sur Hostinger (données intactes), rien d'autre à faire.
- Après bascule DNS : si grave problème dans les 24 h, repasser le DNS sur Hostinger (TTL 300 s). Les messages écrits sur OVH entre-temps seraient perdus, sauf à faire un backup OVH → restore Hostinger (accord de Luk requis). Remettre les secrets GitHub sur Hostinger si besoin.

## 4. Mise à jour GitHub Actions (aucune modif du workflow nécessaire)
Le workflow lit l'hôte via secrets. Dans l'environnement `fluxer-production`, remplacer : `FLUXER_SSH_HOST` (IP/nom OVH), `FLUXER_SSH_PORT`, `FLUXER_KNOWN_HOSTS` (empreinte OVH), `FLUXER_DEPLOY_KEY` (nouvelle clé). Luk saisit ces valeurs lui-même. Révoquer l'ancienne clé après validation.

## 5. Exécution par Claude
Via une session Remote Control avec les accès SSH de Luk (je ne lis ni ne copie jamais de clé). Les scripts sont idempotents quand possible, arrêtent à la première erreur et demandent confirmation avant `cutover`.
