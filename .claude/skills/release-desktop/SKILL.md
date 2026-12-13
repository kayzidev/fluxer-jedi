---
name: release-desktop
description: Publier ou diagnostiquer une release du client desktop Jedi (workflow jedi-desktop.yml, auto-update).
---

# Release desktop

- Release **automatique** à chaque merge sur `main` touchant `fluxer_app/**`, `fluxer_desktop/**`, `packages/**` ou `pnpm-lock.yaml`. Rien à faire à la main dans ce cas.
- Release manuelle : Actions → « Fluxer Jedi · Desktop » → Run workflow (`ref`, `platforms`, `publish_release=true`). Demander l'accord de Luk avant de déclencher.
- Vérifier après release : tag `desktop-<date>-<heure>` créé, assets présents (`releases.win.json`, `.nupkg`, `Setup.exe`, `latest.json`, AppImage), version CalVer strictement croissante.
- Auto-update : feeds sous `releases/latest/download/` (`fluxer_desktop/src/main/JediUpdate*.ts`). Ne pas changer le format des feeds sans plan de migration.
- Pas de signature de code ; aucun secret nécessaire.
