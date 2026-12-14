#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Installed as /usr/local/sbin/fluxer-jedi-pull, run by systemd as root.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin DOCKER_CONFIG=/root/.docker GIT_TERMINAL_PROMPT=0
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_ENV_FILES
registry=ghcr.io/kayzidev/fluxer-jedi
repository=https://github.com/kayzidev/fluxer-jedi.git

promotion() {
  local result
  if ! result=$(docker buildx imagetools inspect --format '{{.Manifest.Digest}}' "$channel" 2>&1); then
    # The channel does not exist until the first approved publication.
    if [[ "$result" == *"$channel: not found"* ]]; then return 0; fi
    echo "Lecture du canal de production impossible." >&2
    return 1
  fi
  [[ "$result" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Digest de production invalide." >&2; return 1; }
  printf '%s' "$result"
}

main_revision() {
  local ref
  ref=$(git ls-remote --exit-code "$repository" refs/heads/main)
  [[ "$ref" =~ ^[0-9a-f]{40}[[:space:]]refs/heads/main$ ]] || return 1
  printf '%s' "${ref:0:40}"
}

install_digest() {
  printf '%s\n' "$1" | /usr/local/sbin/fluxer-jedi-deploy
}

pull_approved() {
  local digest current next active revision head latest
  digest=$(promotion)
  [[ -n "$digest" ]] || return 0
  next="$registry@$digest"
  read -r current < current-image
  active=$(docker inspect --format '{{.Config.Image}}' fluxer-jedi-fluxer-1)
  if [[ "$active" != "$current" ]]; then
    echo "Conteneur différent de la dernière image saine, vérifier le déploiement précédent." >&2
    return 1
  fi
  [[ "$next" != "$current" ]] || return 0
  revision=$(docker buildx imagetools inspect --format '{{index .Image.Config.Labels "org.opencontainers.image.revision"}}' "$next")
  [[ "$revision" =~ ^[0-9a-f]{40}$ ]] || { echo "Révision absente ou invalide." >&2; return 1; }
  head=$(main_revision)
  [[ "$head" == "$revision" ]] || return 0
  if [[ "${1:-}" == --check ]]; then
    echo "Image autorisée pour ${revision:0:12}, contrôle sans déploiement."
    return 0
  fi
  # The deployment script takes its own lock, checks free space, backs up and waits for health.
  latest=$(promotion)
  [[ "$latest" == "$digest" ]] || return 0
  # 75 : appel en cours, le déploiement s'est reporté de lui-même. Le minuteur réessaie.
  local status=0
  install_digest "$digest" || status=$?
  (( status == 75 )) && return 0
  return "$status"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  [[ $EUID -eq 0 && ( $# -eq 0 || ( $# -eq 1 && "$1" == --check ) ) ]] || exit 64
  cd /opt/fluxer-jedi
  case "$(uname -m)" in
    x86_64) channel="$registry:production-amd64" ;;
    aarch64) channel="$registry:production-arm64" ;;
    *) exit 1 ;;
  esac
  pull_approved "$@"
fi
