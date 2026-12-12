<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./fluxer_static/marketing/branding/logo-white.svg">
    <img src="./fluxer_static/marketing/branding/logo-color.svg" alt="Logo" width="400">
  </picture>
</p>

# Fluxer Jedi

Messagerie et VoIP auto-hébergées, **pour un petit groupe d'amis**. Ce n'est pas un projet visant le grand public ni un déploiement de masse : l'instance tourne sur [fluxer.kayzi.fr](https://fluxer.kayzi.fr) et les nouveautés sont ajoutées au fil des besoins du groupe (soundboard, plaques de pseudo, décorations d'avatar, rich presence, import Discord…).

Le projet est basé sur [Fluxer](https://github.com/fluxerapp/fluxer) (AGPL-3.0-or-later).

## Télécharger le client desktop

Les installeurs sont publiés dans les [Releases GitHub](https://github.com/kayzidev/fluxer-jedi/releases/latest). Lance ensuite le client et connecte-toi à `fluxer.kayzi.fr`.

| Plateforme | Téléchargement |
| --- | --- |
| Windows | [Installer (x64)][win-setup-x64] |
| Windows | [Portable (x64)][win-portable-x64] |
| Linux | [rpm (x64)][linux-rpm-x64] |
| Linux | [AppImage (x64)][linux-appimage-x64] |
| Linux | [tar.gz (x64)][linux-targz-x64] |

Le client desktop embarque sa propre copie de l'interface web et **ne se met pas à jour tout seul** (l'updater officiel est volontairement coupé, il écraserait les fonctions de ce projet). Pour mettre à jour, retélécharge la dernière release. Tu peux aussi utiliser directement le [client web](https://fluxer.kayzi.fr), toujours à jour.

## Auto-hébergement

Le serveur se déploie en un conteneur (voir `deploy/hostinger`). Le guide d'auto-hébergement d'origine reste valable : [self-hosting guide][docs-selfhost] et [rexctl][docs-rexctl].

## Compiler depuis les sources

- Client desktop : lance manuellement le workflow GitHub Actions **« Fluxer Jedi · Desktop »** (option *publish_release* pour publier une release). Pour packager à la main sous Linux, voir [fluxer_desktop/PACKAGING.md](fluxer_desktop/PACKAGING.md).
- Conventions de développement et commandes de vérification : [AGENTS.md](AGENTS.md).

## Licence

Le code est sous licence [AGPL-3.0-or-later](./LICENSE) : toute personne utilisant l'instance a le droit d'obtenir le code source, c'est ce dépôt public.

Les illustrations (logo, icônes, badges, avatars par défaut) sont sous [CC BY-SA 4.0](./fluxer_static/LICENSE). Les éléments tiers gardent leurs propres conditions, listées dans [fluxer_static/THIRD_PARTY_LICENSES.md](./fluxer_static/THIRD_PARTY_LICENSES.md).

[win-setup-x64]: https://github.com/kayzidev/fluxer-jedi/releases/latest/download/Fluxer-Jedi-win-x64-Setup.exe
[win-portable-x64]: https://github.com/kayzidev/fluxer-jedi/releases/latest/download/Fluxer-Jedi-win-x64-Portable.zip
[linux-rpm-x64]: https://github.com/kayzidev/fluxer-jedi/releases/latest/download/Fluxer-Jedi-linux-x64.rpm
[linux-appimage-x64]: https://github.com/kayzidev/fluxer-jedi/releases/latest/download/Fluxer-Jedi-linux-x64.AppImage
[linux-targz-x64]: https://github.com/kayzidev/fluxer-jedi/releases/latest/download/Fluxer-Jedi-linux-x64.tar.gz
[docs-selfhost]: https://docs.fluxer.com/operator/
[docs-rexctl]: https://docs.fluxer.com/operator/with-rexctl/
