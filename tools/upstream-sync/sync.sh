#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Prépare une branche de fusion upstream -> fork SANS jamais toucher à main.
# Usage : tools/upstream-sync/sync.sh [branche-upstream=main]
set -euo pipefail

UPSTREAM_URL="${UPSTREAM_URL:-https://github.com/fluxerapp/fluxer.git}"
UPSTREAM_BRANCH="${1:-main}"
BASE_BRANCH="${BASE_BRANCH:-main}"
TARGET="sync/upstream-$(date +%Y%m%d)"
# Fichiers générés : on prend la version upstream puis on régénère.
GENERATED_RE='(\.po$|/openapi[^/]*\.json$|cassandra_target_schema\.json$|pnpm-lock\.yaml$|Cargo\.lock$|/gen\.go$)'

cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain)" ] || { echo "Arbre de travail sale : commit/stash d'abord." >&2; exit 1; }

git remote get-url upstream >/dev/null 2>&1 || git remote add upstream "$UPSTREAM_URL"
git fetch origin "$BASE_BRANCH"
git fetch upstream "$UPSTREAM_BRANCH"
git checkout -B "$TARGET" "origin/$BASE_BRANCH"

echo "→ $(git rev-list --count HEAD..upstream/"$UPSTREAM_BRANCH") commits upstream à intégrer"
if git merge --no-commit --no-ff "upstream/$UPSTREAM_BRANCH"; then
	echo "✓ Fusion sans conflit."
else
	conflicts=$(git diff --name-only --diff-filter=U)
	generated=$(grep -E "$GENERATED_RE" <<<"$conflicts" || true)
	manual=$(grep -vE "$GENERATED_RE" <<<"$conflicts" || true)
	if [ -n "$generated" ]; then
		echo "$generated" | xargs git checkout --theirs --
		echo "$generated" | xargs git add --
		echo "→ Fichiers générés pris côté upstream (à régénérer, voir docs/fork/UPSTREAM_SYNC.md) :"
		echo "$generated" | sed 's/^/    /'
	fi
	if [ -n "$manual" ]; then
		echo "⚠ Conflits à résoudre À LA MAIN (zones où le fork patche l'upstream) :" >&2
		echo "$manual" | sed 's/^/    /' >&2
		echo "Résous-les, puis : git add . && git commit, et lance les vérifications." >&2
		exit 2
	fi
fi

git commit --no-edit -m "chore: merge upstream/$UPSTREAM_BRANCH" || true
node tools/upstream-sync/check-fork-features.mjs
echo "Branche $TARGET prête. Régénère i18n/openapi, lance lint/typecheck/test/knip, puis ouvre une PR (ne merge pas sans validation)."
