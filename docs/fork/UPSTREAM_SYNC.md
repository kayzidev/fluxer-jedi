# Mettre à jour le fork depuis l'upstream (`fluxerapp/fluxer`)

> Règle d'or : **on ne fusionne jamais l'upstream directement dans `main`** (un push sur `main` part en prod).
> On passe par une branche `sync/upstream-AAAAMMJJ` + PR, avec la CI verte.

## 1. État des lieux (mesuré le 2026-12-12)

- Dernier ancêtre commun : `49cb1b2c`. Le fork a **36 commits** d'avance, l'upstream **271**.
- Le fork touche 224 fichiers, l'upstream 2 844 ; **~100 fichiers sont modifiés des deux côtés**.
- Fusion d'essai : **53 conflits**, dont **44 sont des catalogues `.po`** (générés, régénérables).
  Les **9 vrais conflits** sont dans les zones où le fork patche des fichiers upstream :

| Fichier | Feature du fork concernée |
| :--- | :--- |
| `fluxer_api/.../message/MessageDataRepository.ts` | Discord claim / import de messages |
| `fluxer_api/.../database/capture/CdcRecords.ts` | tables Discord claim |
| `fluxer_app/.../layout/GuildsLayout.tsx`, `AppLayoutHooks.ts`, `AppLayoutTypes.ts`, `NagbarContainer.tsx` | nagbar Discord claim |
| `fluxer_gateway/.../rpc/metrics.gleam` | rich presence |
| `packages/schema/.../UserRequestSchemas.ts` | nameplates / décorations (champs profil) |
| `tools/dev/cassandra_target_schema.json` | généré (schéma Cassandra) |

## 2. Inventaire des features du fork

La source de vérité est [`fork-features.json`](./fork-features.json) : pour chaque feature, la liste des
fichiers **possédés** par le fork et des **branchements** (fichier upstream + motif qui doit rester présent).
Features suivies : `discord-claim`, `discord-migrator`, `nameplates`, `avatar-decorations`, `rich-presence`,
`admin-connection-presets`, `hostinger-deploy`.

Le script `node tools/upstream-sync/check-fork-features.mjs` vérifie après chaque fusion que rien n'a disparu
(fichier supprimé, branchement écrasé). **Toute nouvelle feature du fork doit être ajoutée au manifeste dans
la même PR.**

## 3. Procédure de mise à jour

1. `tools/upstream-sync/sync.sh` (depuis un arbre propre) : fetch upstream, crée `sync/upstream-AAAAMMJJ`
   depuis `origin/main`, fusionne, prend côté upstream les fichiers générés en conflit, lance le contrôle du manifeste.
   Code de sortie `2` = il reste des conflits manuels.
2. Résoudre les conflits manuels **en gardant les deux intentions** (code upstream + branchement du fork).
3. Régénérer : `pnpm install`, `pnpm i18n:source-sync`, `pnpm openapi:generate`, et regénérer
   `fluxer_rexctl/internal/adminapi/gen.go` / `tools/dev/cassandra_target_schema.json` selon les scripts du dépôt
   si leurs sources ont changé.
4. Vérifier : `pnpm lint && pnpm knip && pnpm typecheck && pnpm test`, puis selon la zone touchée
   `cargo fmt/clippy/test` et `tools/ci/run.sh gateway --step all_checks` (voir `AGENTS.md` §4).
5. Pousser la branche, ouvrir une PR (titre Conventional Commits : `chore: merge upstream/main`),
   attendre la CI, **tester sur un environnement de dev avant de merger** (merger = déployer en prod).
6. Fusionner avec un **vrai commit de merge** (pas de squash, pas de rebase de `main`) : les prochaines
   mises à jour ne re-conflicteront alors que sur le nouveau delta.
7. Rollback : `deploy/hostinger` fait une sauvegarde pré-déploiement ; sinon `git revert -m 1 <merge>`.

## 4. Surveillance automatique

`.github/workflows/upstream-sync-check.yml` (chaque lundi 6h UTC + déclenchement manuel) fait la fusion d'essai
dans un checkout jetable, vérifie le manifeste, puis lance lint / knip / typecheck / tests TypeScript.
Il **ne pousse rien** ; un job rouge = il y a du travail de fusion à anticiper (résumé du job = liste des conflits).
Le job Rust/Gleam reste à lancer sur la PR de sync (le runner Rust upstream n'existe pas sur ce fork).

## 5. Réduire les conflits à l'avenir

- **Nouveau code du fork = nouveaux fichiers** dans des dossiers dédiés (`features/<nom>/`, `api/<domaine>/...`),
  jamais ajouté dans de gros fichiers upstream existants.
- Côté upstream, se limiter à **1 ligne de branchement** (import + enregistrement), idéalement regroupée en
  bas de liste pour éviter les collisions de contexte. Les 4 fichiers de layout et `UserRequestSchemas.ts` sont
  les premiers candidats à un refactor « point d'extension unique ».
- Pas de reformatage ni de tri d'imports « au passage » dans les fichiers upstream.
- Ne pas committer à la main les fichiers générés (`.po`, openapi, `gen.go`, schéma Cassandra) dans des PR mélangées :
  les régénérer dans un commit séparé pour pouvoir les jeter lors d'un conflit.
- Synchroniser souvent (toutes les 1 à 2 semaines) : un petit delta se fusionne beaucoup mieux que 271 commits.
