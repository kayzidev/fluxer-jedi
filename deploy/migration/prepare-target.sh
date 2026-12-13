#!/usr/bin/env bash
# Prépare le serveur OVH (idempotent). Usage : NEW_HOST=user@ovh OLD_HOST=x ./prepare-target.sh
source "$(dirname "$0")/common.sh"
scp -q ../hostinger/compose.yaml ../hostinger/deploy.sh ../hostinger/ssh-entrypoint.sh "$NEW_HOST:/tmp/"
ssh "$NEW_HOST" 'set -e; command -v docker >/dev/null || { echo "Installer Docker Engine + Compose v2 d abord"; exit 1; }
sudo install -d -m 0755 /opt/fluxer-jedi
sudo install -m 0644 /tmp/compose.yaml /opt/fluxer-jedi/compose.yaml
sudo install -m 0755 /tmp/deploy.sh /usr/local/sbin/fluxer-jedi-deploy
sudo install -m 0755 /tmp/ssh-entrypoint.sh /usr/local/sbin/fluxer-jedi-ssh
echo "Reste à faire à la main : fluxer.env (depuis le modèle), compte fluxer-deploy, sudoers, proxy+TLS."'
