#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# govulncheck avec une liste d'exceptions explicite et temporaire.
# Usage : govulncheck-allowlist.sh GO-XXXX-1 GO-XXXX-2 ...
# Échoue si une vulnérabilité atteignable est trouvée hors de la liste, ou si govulncheck lui-même échoue
# (en mode JSON il sort en 0 même avec des vulnérabilités, donc tout code non nul est une vraie erreur).
set -euo pipefail

allowed="$(printf '%s\n' "$@" | jq -R . | jq -s .)"
out="$(mktemp)"
trap 'rm -f "$out"' EXIT

go run golang.org/x/vuln/cmd/govulncheck@v1.9.0 -format json ./... >"$out"

# Garde-fou : sans message « config », govulncheck n'a pas pu analyser (réseau, base de vulnérabilités...) → échec.
if ! jq -e -s 'any(.[]; .config != null)' "$out" >/dev/null 2>&1; then
	echo "govulncheck n'a produit aucune analyse exploitable" >&2
	exit 1
fi

# Une vulnérabilité « atteignable » = un finding dont la trace contient un symbole appelé.
found="$(jq -s -r --argjson allowed "$allowed" '
	[.[] | select(.finding != null) | .finding
		| select(.trace[0].function != null)
		| .osv] | unique
	| {all: ., blocking: (. - $allowed)}' "$out")"

echo "govulncheck : $(jq -c '.all' <<<"$found") atteignables ; hors liste : $(jq -c '.blocking' <<<"$found")"
if [ "$(jq '.blocking | length' <<<"$found")" -ne 0 ]; then
	exit 1
fi
