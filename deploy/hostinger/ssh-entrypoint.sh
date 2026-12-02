#!/usr/bin/env bash
# OpenSSH forced command. Install root-owned in /usr/local/sbin.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
digest=${SSH_ORIGINAL_COMMAND:-}
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Digest invalide." >&2; exit 1; }
{ printf '%s\n' "$digest"; cat; } | sudo -n /usr/local/sbin/fluxer-jedi-deploy
