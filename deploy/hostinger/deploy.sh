#!/usr/bin/env bash
# Install as a root-owned, non-writable /usr/local/sbin/fluxer-jedi-deploy.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin DOCKER_CONFIG=/root/.docker
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_ENV_FILES
base=/opt/fluxer-jedi
registry=ghcr.io/kayzidev/fluxer-jedi
[[ $EUID -eq 0 ]] || { echo "Exécution réservée à root." >&2; exit 1; }
# --force installe même si quelqu'un est en appel (installation manuelle uniquement).
force=
case "$#:${1:-}" in
  0:) ;;
  1:--force) force=1 ;;
  *) echo "Le digest doit arriver sur stdin (seule option : --force)." >&2; exit 1 ;;
esac
IFS= read -r digest
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Digest invalide." >&2; exit 1; }
cd "$base"
exec 9>.deploy.lock
flock -w 30 9
docker_compose=(docker compose --project-name fluxer-jedi --file "$base/compose.yaml")
current=
if [[ -f current-image ]]; then
  read -r current < current-image
  [[ "$current" =~ ^(ghcr\.io/kayzidev/fluxer-jedi@sha256:[0-9a-f]{64}|localhost/fluxer-jedi:sha-[0-9a-f]{40})$ ]]
fi
next="$registry@$digest"
if [[ "$next" == "$current" ]] && FLUXER_IMAGE="$current" "${docker_compose[@]}" exec -T fluxer fluxerd health; then
  echo "Cette image est déjà déployée et saine."
  exit 0
fi
# Image et sauvegarde ont besoin de place : ne pas déployer sur un disque presque plein.
free_kb=$(df -Pk "$base" | awk 'NR==2 {print $4}')
(( free_kb >= 10 * 1024 * 1024 )) || { echo "Moins de 10 Go libres : déploiement annulé." >&2; exit 1; }
# Ne garder que les N sauvegardes pré-déploiement les plus récentes (noms horodatés, triés par date).
prune_backups() {
  local files=(backups/predeploy-*.tar.zst) i
  for ((i = 0; i < ${#files[@]} - $1; i++)); do rm -f -- "${files[i]}"; done
}
# GitHub Actions forwards its short-lived, read-only package token over SSH.
# Do not retain registry credentials or pass the token as an argument.
if IFS= read -r ghcr_user; then
  IFS= read -r ghcr_token
  [[ "$ghcr_user" =~ ^[a-zA-Z0-9_-]+(\[bot\])?$ && -n "$ghcr_token" ]]
  auth_dir="$(mktemp -d)"
  trap 'rm -rf -- "$auth_dir"' EXIT
  printf '%s' "$ghcr_token" | docker --config "$auth_dir" login ghcr.io -u "$ghcr_user" --password-stdin >/dev/null
  unset ghcr_token
  docker --config "$auth_dir" pull "$next"
  rm -rf -- "$auth_dir"
  trap - EXIT
else
  docker pull "$next"
fi
# Une mise à jour redémarre LiveKit avec le reste : on ne la lance pas pendant un appel.
# Code 75 = reportée ; le minuteur du VPS réessaie deux minutes plus tard.
defer_during_call() {
  [[ -n "$current" && -z "$force" ]] || return 0
  local people
  if ! people=$(FLUXER_IMAGE="$current" "${docker_compose[@]}" exec -T fluxer fluxerd voice-active 2>/dev/null) \
    || ! [[ "$people" =~ ^[0-9]+$ ]]; then
    echo "Impossible de savoir si un appel est en cours : mise à jour lancée quand même." >&2
    return 0
  fi
  if (( people > 0 )); then
    echo "$people personne(s) en appel : mise à jour reportée."
    exit 75
  fi
}
defer_during_call
if [[ -n "$current" ]]; then
  install -d -m 0700 backups
  stamp="$(date -u +%Y%m%dT%H%M%S)-${digest:7:12}"
  tmp="$(mktemp "backups/.predeploy-$stamp.XXXXXX")"
  trap 'rm -f -- "$tmp"' EXIT
  # Base seule, à chaud : rien n'est arrêté. Les fichiers, l'index de recherche et les autres
  # volumes restent dans le volume Docker, que le nouveau conteneur reprend tel quel.
  FLUXER_IMAGE="$current" "${docker_compose[@]}" exec -T fluxer \
    fluxerd backup --pre-upgrade --skip uploads,search,valkey,nats,certificates --out - > "$tmp"
  test -s "$tmp"
  mv -- "$tmp" "backups/predeploy-$stamp.tar.zst"
  trap - EXIT
  printf '%s\n' "$current" > previous-image
  # Borne le disque même si les déploiements échouent à répétition.
  prune_backups 3
fi
# Dernier contrôle juste avant le redémarrage : quelqu'un a pu rejoindre pendant la sauvegarde.
defer_during_call
if ! FLUXER_IMAGE="$next" "${docker_compose[@]}" up -d --pull never --wait --wait-timeout 480; then
  echo "Instance non saine. Dernière image saine : ${current:-aucune}. Aucune restauration automatique." >&2
  FLUXER_IMAGE="$next" "${docker_compose[@]}" ps >&2 || true
  exit 1
fi
printf '%s\n' "$next" > .current-image.new
mv -- .current-image.new current-image
printf 'Image active : %s\n' "$next"

prune_backups 2
# Ne garder que les images de la version active et de la précédente.
keep=$(docker image inspect --format '{{.Id}}' "$next" ${current:+"$current"}) || exit 0
for id in $(docker images --all --quiet --no-trunc "$registry" | sort -u); do
  grep -qxF "$id" <<<"$keep" || docker image rm "$id" >/dev/null || echo "Image non supprimée : $id" >&2
done
