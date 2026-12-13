---
name: verif-avant-pr
description: Checklist de vérification avant d'ouvrir une PR sur fluxer-jedi (selon les zones touchées).
---

# Vérifs avant PR

1. `git diff --name-only origin/main...HEAD` pour lister les zones touchées.
2. Lancer **uniquement** les vérifs correspondantes (table section 4 d'`AGENTS.md`) : TS (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm knip`), i18n (`pnpm i18n:compile`), Rust (`cargo fmt --check`, `clippy -D warnings`, `cargo test`), gateway (`tools/ci/run.sh gateway --step all_checks`), Go (`go vet`, `go test`, `govulncheck`), workflows (`actionlint`), déploiement (`bash -n` + `docker compose config`).
3. En cas d'échec : ne relancer que ce qui a échoué après correction. Ne jamais désactiver un test pour passer au vert.
4. Vérifier : pas de secret/IP/donnée perso dans le diff (repo public), code Jedi isolé dans ses modules, nouvelle route = auth + test d'autorisation.
5. Titre de PR en Conventional Commits (≤ 72 car.). Corps : ce qui change, vérifs lancées / non lancées (et pourquoi).
6. Ne jamais pousser sur `main` ni merger : seul Luk merge.
