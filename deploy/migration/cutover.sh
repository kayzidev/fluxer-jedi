#!/usr/bin/env bash
# Coupure + backup final + restore. Demande confirmation. Ne touche pas au DNS.
source "$(dirname "$0")/common.sh"
img=$(ssh "$OLD_HOST" "sudo cat $BASE/current-image")
confirm "Arrêter Fluxer sur l ancien serveur (coupure) ?"
ssh "$OLD_HOST" "cd $BASE && FLUXER_IMAGE=$img sudo -E docker compose -p fluxer-jedi -f compose.yaml exec -T fluxer fluxerd backup --out - > /tmp/final.tar.zst"
sum=$(ssh "$OLD_HOST" "sha256sum /tmp/final.tar.zst | cut -d' ' -f1")
ssh "$OLD_HOST" "cat /tmp/final.tar.zst" | ssh "$NEW_HOST" "cat > /tmp/final.tar.zst"
[[ "$(ssh "$NEW_HOST" "sha256sum /tmp/final.tar.zst | cut -d' ' -f1")" == "$sum" ]] || { echo "Checksum différent"; exit 1; }
ssh "$OLD_HOST" "cd $BASE && FLUXER_IMAGE=$img sudo -E docker compose -p fluxer-jedi -f compose.yaml stop fluxer"
echo "Image à lancer sur OVH : $img — restore: fluxerd restore --check /tmp/final.tar.zst, puis démarrer."
