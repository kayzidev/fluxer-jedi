#!/usr/bin/env bash
# Install as a root-owned, non-writable /usr/local/sbin/fluxer-jedi-deploy.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin DOCKER_CONFIG=/root/.docker
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_ENV_FILES
base=/opt/fluxer-jedi
registry=ghcr.io/kayzidev/fluxer-jedi
[[ $EUID -eq 0 ]] || { echo "Exécution réservée à root." >&2; exit 1; }
[[ $# -eq 0 ]] || { echo "Le digest doit arriver sur stdin." >&2; exit 1; }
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
if [[ -n "$current" ]]; then
  install -d -m 0700 backups
  stamp="$(date -u +%Y%m%dT%H%M%S)-${digest:7:12}"
  tmp="$(mktemp "backups/.predeploy-$stamp.XXXXXX")"
  trap 'rm -f -- "$tmp"' EXIT
  FLUXER_IMAGE="$current" "${docker_compose[@]}" exec -T fluxer fluxerd backup --out - > "$tmp"
  test -s "$tmp"
  mv -- "$tmp" "backups/predeploy-$stamp.tar.zst"
  trap - EXIT
  printf '%s\n' "$current" > previous-image
  # Borne le disque même si les déploiements échouent à répétition.
  prune_backups 3
fi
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
