#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
set -euo pipefail
# shellcheck source=deploy/hostinger/pull.sh
source "$(dirname "$0")/pull.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
channel="$registry:production-amd64"
approved="sha256:$(printf 'a%.0s' {1..64})"
live="$registry@sha256:$(printf 'b%.0s' {1..64})"
sha=$(printf 'c%.0s' {1..40})

docker() {
  case "$1 ${2:-}" in
    "inspect --format")
      if [[ $scenario == drift ]]; then echo mismatch; else echo "$live"; fi ;;
    "buildx imagetools")
      if [[ "${!#}" == "$channel" ]]; then
        case "$scenario" in
          missing) echo "ERROR: $channel: not found" >&2; return 1 ;;
          outage) echo "network timeout" >&2; return 1 ;;
          invalid) echo "not-a-digest" ;;
          unchanged) echo "${live#*@}" ;;
          changed)
            if [[ -f seen ]]; then echo "${live#*@}"; else touch seen; echo "$approved"; fi ;;
          *) echo "$approved" ;;
        esac
      elif [[ "${!#}" == "$registry@$approved" ]]; then
        if [[ $scenario == unsigned ]]; then echo invalid; else echo "$sha"; fi
      else
        return 1
      fi ;;
    *) return 1 ;;
  esac
}
git() {
  local revision=$sha
  if [[ $scenario == stale ]]; then revision=$(printf 'd%.0s' {1..40}); fi
  printf '%s\trefs/heads/main\n' "$revision"
}
install_digest() {
  if [[ $scenario == in_call ]]; then return 75; fi
  if [[ $scenario == broken ]]; then return 1; fi
  printf '%s\n' "$1" >> installed
}
echo "$live" > current-image
for scenario in missing unchanged stale changed; do
  pull_approved
done
scenario=in_call
pull_approved
[[ ! -e installed ]]
for scenario in invalid outage drift unsigned broken; do
  # Keep errexit enabled in the child, including failures inside command substitutions.
  set +e
  ( set -e; pull_approved ) 2>/dev/null
  result=$?
  set -e
  [[ $result != 0 ]] || { echo "Unexpected success: $scenario"; exit 1; }
done
scenario=approved
pull_approved --check
[[ ! -e installed ]]
pull_approved
[[ $(cat installed) == "$approved" ]]
echo "Pull checks passed"
