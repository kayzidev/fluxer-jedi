#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Determine whether the Hostinger monolith Docker image needs a full rebuild,
# an incremental patched rebuild (via packaging/monolith/Dockerfile --target patched),
# or can be skipped entirely.
set -euo pipefail

event="push"
head_ref="HEAD"
before_sha=""
requested_mode="auto"
requested_only=""
explicit_base_image=""
default_base_image=""
latest_sha=""
base_sha=""
files_file=""

usage() {
	cat >&2 <<'EOF'
usage: plan-build.sh [options]

options:
  --event <push|workflow_dispatch|pull_request>
  --head <git-ref>
  --before <sha>
  --mode <auto|full|patched>
  --only <comma-separated parts>
  --base-image <image-ref>
  --default-base-image <image-ref>
  --latest-sha <sha>
  --base-sha <sha>
  --files-file <path>
EOF
	exit 64
}

while [[ $# -gt 0 ]]; do
	case "$1" in
	--event) event="${2:?}"; shift 2 ;;
	--head) head_ref="${2:?}"; shift 2 ;;
	--before) before_sha="${2:-}"; shift 2 ;;
	--mode) requested_mode="${2:?}"; shift 2 ;;
	--only) requested_only="${2:-}"; shift 2 ;;
	--base-image) explicit_base_image="${2:-}"; shift 2 ;;
	--default-base-image) default_base_image="${2:-}"; shift 2 ;;
	--latest-sha) latest_sha="${2:-}"; shift 2 ;;
	--base-sha) base_sha="${2:-}"; shift 2 ;;
	--files-file) files_file="${2:?}"; shift 2 ;;
	-h|--help) usage ;;
	*) echo "Option inconnue : $1" >&2; usage ;;
	esac
done

VALID_PARTS=(fluxerd gateway api app server share)

emit() {
	local mode="$1" only="$2" base_image="$3" reason="$4"
	printf 'mode=%s\n' "$mode"
	printf 'only=%s\n' "$only"
	printf 'base_image=%s\n' "$base_image"
	printf 'reason=%s\n' "$reason"
}

is_valid_sha() {
	[[ "$1" =~ ^[0-9a-f]{40}$ && "$1" != "0000000000000000000000000000000000000000" ]]
}

is_ancestor() {
	local sha="$1"
	is_valid_sha "$sha" && git cat-file -e "${sha}^{commit}" 2>/dev/null && git merge-base --is-ancestor "$sha" "$head_ref" 2>/dev/null
}

normalize_only() {
	local raw="$1" part
	local -A seen=()
	local ordered=()
	IFS=',' read -ra items <<<"$raw"
	for part in "${items[@]}"; do
		part="${part//[[:space:]]/}"
		[[ -n "$part" ]] || continue
		case "$part" in
		fluxerd|gateway|api|app|server|share) seen[$part]=1 ;;
		*) echo "Composant --only invalide : $part (attendu : ${VALID_PARTS[*]})" >&2; exit 1 ;;
		esac
	done
	for part in "${VALID_PARTS[@]}"; do
		[[ -n "${seen[$part]:-}" ]] && ordered+=("$part")
	done
	local IFS=','
	printf '%s' "${ordered[*]}"
}

# Classify a list of changed file paths (read on stdin).
# Sets global variables: CLASS_REQUIRES_FULL (0|1), CLASS_FULL_TRIGGER, CLASS_PARTS (comma-separated).
classify_files() {
	CLASS_REQUIRES_FULL=0
	CLASS_FULL_TRIGGER=""
	CLASS_PARTS=""
	local -A parts=()
	local path=""

	while IFS= read -r path; do
		[[ -n "$path" ]] || continue
		case "$path" in
		# Non-runtime / documentation / repo-meta files: never affect the Docker image
		AGENTS.md|CLAUDE.md|README.md|*.md|Makefile|.editorconfig|.envrc|.gitignore|.ignore|biome.json|eslint.config.mjs|knip.json|deny.toml)
			;;
		fluxer_docs/*|deploy/*|.github/*|.claude/*|.devcontainer/*|.well-known/*|fluxer_rexctl/*|fluxer_stage_relay/*|tools/lint/*|tools/dev/*|tools/fonts/*|tools/discord-migrator/*|config/*)
			;;
		# Desktop app is excluded from monolith image (only native Cargo.toml manifests participate in Cargo workspace metadata)
		fluxer_desktop/native/*/Cargo.toml)
			CLASS_REQUIRES_FULL=1
			CLASS_FULL_TRIGGER="${CLASS_FULL_TRIGGER:-$path}"
			;;
		fluxer_desktop/*)
			;;

		# Changes that require a full monolith rebuild (native deps, base runtime, Cargo lock/workspace, dist scripts)
		packaging/monolith/*|packaging/runtime-packages|tools/dist/*|fluxer_media_proxy/*|rust-toolchain.toml|.dockerignore)
			CLASS_REQUIRES_FULL=1
			CLASS_FULL_TRIGGER="${CLASS_FULL_TRIGGER:-$path}"
			;;

		# Rust workspace manifest/lock: only the Rust consumers (unified server + app WASM crates) are rebuilt.
		# Native system libraries live in packaging/monolith + fluxer_media_proxy/tools (full rebuild above).
		Cargo.toml|Cargo.lock)
			parts[server]=1
			parts[app]=1
			;;

		# Incremental patchable components
		fluxer_native/*)
			parts[fluxerd]=1
			;;
		fluxer_gateway/*)
			parts[gateway]=1
			;;
		fluxer_api/*)
			parts[api]=1
			;;
		fluxer_app/*|fluxer_static/*|fluxer_app_proxy/scripts/*|tools/ci/*)
			parts[app]=1
			;;
		fluxer_admin/*|fluxer_app_proxy/*|fluxer_common/*|fluxer_gifs/*|fluxer_messages/*|fluxer_push/*|fluxer_server/*|fluxer_snowflakes/*|fluxer_svc/*|fluxer_unfurl/*|fluxer_users/*)
			parts[server]=1
			;;
		packages/markdown_parser/*)
			parts[app]=1
			parts[server]=1
			;;
		packages/*|package.json|pnpm-lock.yaml|pnpm-workspace.yaml|tsconfig.json|tsconfigs/*|patches/*)
			parts[api]=1
			parts[app]=1
			parts[server]=1
			;;
		packaging/fonts.conf|packaging/systemd/*|LICENSE)
			parts[share]=1
			;;

		# Unknown path: fail-safe to full rebuild
		*)
			CLASS_REQUIRES_FULL=1
			CLASS_FULL_TRIGGER="${CLASS_FULL_TRIGGER:-$path}"
			;;
		esac
	done

	local ordered=() part
	for part in "${VALID_PARTS[@]}"; do
		[[ -n "${parts[$part]:-}" ]] && ordered+=("$part")
	done
	local IFS=','
	CLASS_PARTS="${ordered[*]}"
}

list_changed_files() {
	local since_sha="$1"
	if [[ -n "$files_file" ]]; then
		cat "$files_file"
	else
		git diff --name-only "${since_sha}..${head_ref}"
	fi
}

case "$requested_mode" in
full)
	emit "full" "" "" "Rebuild complet demandé manuellement."
	exit 0
	;;
patched)
	target_base="${explicit_base_image:-$default_base_image}"
	if [[ -z "$target_base" ]]; then
		echo "Aucune image de base fournie pour le mode patched." >&2
		exit 1
	fi
	if [[ -z "$explicit_base_image" && -z "$base_sha" ]]; then
		echo "Image de base introuvable dans GHCR ($target_base). Lance d'abord un build en mode full." >&2
		exit 1
	fi
	if [[ -n "$requested_only" ]]; then
		only_norm="$(normalize_only "$requested_only")"
		[[ -n "$only_norm" ]] || { echo "Le paramètre --only ne contient aucun composant valide." >&2; exit 1; }
		emit "patched" "$only_norm" "$target_base" "Rebuild incrémental manuel ($only_norm) sur $target_base."
		exit 0
	fi
	if [[ -n "$files_file" ]] || is_ancestor "$base_sha"; then
		classify_files < <(list_changed_files "$base_sha")
		if [[ "$CLASS_REQUIRES_FULL" -eq 1 ]]; then
			echo "Les changements depuis la base ($CLASS_FULL_TRIGGER) nécessitent un build full." >&2
			exit 1
		fi
		if [[ -z "$CLASS_PARTS" ]]; then
			emit "skip" "" "" "Aucun composant applicatif modifié depuis l'image de base."
			exit 0
		fi
		emit "patched" "$CLASS_PARTS" "$target_base" "Rebuild incrémental manuel ($CLASS_PARTS) depuis ${base_sha:0:8}."
		exit 0
	fi
	echo "Impossible de déduire --only sans --base-sha ancêtre de HEAD ; spécifie --only ou utilise mode=full." >&2
	exit 1
	;;
auto)
	;;
*)
	echo "Mode invalide : $requested_mode (attendu : auto, full, patched)" >&2
	exit 1
	;;
esac

# --- Mode auto ---

# 1. Check if we already have a latest published image for this architecture.
if [[ -n "$files_file" && -n "$latest_sha" ]] || is_ancestor "$latest_sha"; then
	classify_files < <(list_changed_files "$latest_sha")
	if [[ "$CLASS_REQUIRES_FULL" -eq 0 && -z "$CLASS_PARTS" ]]; then
		emit "skip" "" "" "Aucun fichier impactant l'image Docker modifié depuis ${latest_sha:0:8}."
		exit 0
	fi

	# Something affecting the image changed. Can we patch on top of base-<arch>?
	target_base="${explicit_base_image:-$default_base_image}"
	if [[ -n "$target_base" ]] && { [[ -n "$files_file" && -n "$base_sha" ]] || is_ancestor "$base_sha"; }; then
		classify_files < <(list_changed_files "$base_sha")
		if [[ "$CLASS_REQUIRES_FULL" -eq 1 ]]; then
			emit "full" "" "" "Rebuild complet requis (modification de $CLASS_FULL_TRIGGER)."
			exit 0
		fi
		if [[ -z "$CLASS_PARTS" ]]; then
			emit "skip" "" "" "Aucun composant applicatif modifié depuis l'image de base ${base_sha:0:8}."
			exit 0
		fi
		# Refresh the base image cleanly if all 4 heavy components diverged from base.
		if [[ ",$CLASS_PARTS," == *",server,"* && ",$CLASS_PARTS," == *",api,"* && ",$CLASS_PARTS," == *",app,"* && ",$CLASS_PARTS," == *",gateway,"* ]]; then
			emit "full" "" "" "Tous les composants principaux ont changé depuis ${base_sha:0:8} : rebuild complet pour rafraîchir l'image de base."
			exit 0
		fi
		emit "patched" "$CLASS_PARTS" "$target_base" "Rebuild incrémental ($CLASS_PARTS) sur $target_base (depuis ${base_sha:0:8})."
		exit 0
	fi

	emit "full" "" "" "Aucune image de base exploitable : rebuild complet pour initialiser base et les caches."
	exit 0
fi

# 2. Bootstrap state (no latest-<arch> tag published yet in GHCR).
# Avoid triggering a cold full build on push events that only touch docs/workflows/deploy files.
if [[ "$event" == "push" ]] && { [[ -n "$files_file" ]] || is_ancestor "$before_sha"; }; then
	classify_files < <(list_changed_files "$before_sha")
	if [[ "$CLASS_REQUIRES_FULL" -eq 0 && -z "$CLASS_PARTS" ]]; then
		emit "skip" "" "" "Push sans impact sur l'image Docker (docs/deploy/CI uniquement)."
		exit 0
	fi
fi

emit "full" "" "" "Image de base initiale absente : rebuild complet avec mise en cache GHCR."
