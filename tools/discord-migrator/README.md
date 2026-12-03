# Migration avancée Discord → Fluxer Jedi

Outil CLI en **2 étapes** (archive locale + import résumable) pour migrer un serveur Discord complet vers Fluxer **sans rien perdre** :

- **Structure & permissions** : rôles (couleurs, hiérarchie, permissions, `hoist`, mentionnable, emojis/icônes), catégories, salons texte / annonces / vocal / forum / média, tags de forum, sujets, slowmode, NSFW et toutes les **permissions par salon (`permission_overwrites` par rôle)**.
- **Identité & assets** : icône, bannière, splash, emojis custom (statiques & animés) et stickers (PNG/APNG/GIF).
- **Historique complet** : messages des salons et threads/posts de forum, avec **dates d'origine exactes** (timestamps Discord conservés dans les Snowflakes Fluxer), **dates d'édition (`edited_timestamp`)**, **messages épinglés** (sans spam système), **nom & avatar d'auteur** (depuis l'archive locale), **réponses (`message_reference`)**, **embeds**, **pièces jointes ré-hébergées sur le CDN Fluxer**, et réécriture automatique des mentions (`#salon`, `@rôle`, `@Membre`, `:emoji:`).
- **Résumable & sûr** : tout l'avancement est sauvegardé dans `<archive>/import-state.json`. En cas d'interruption (Ctrl+C, réseau), relancer la commande reprend exactement là où elle s'est arrêtée sans doublons.

---

## Prérequis Discord (une seule fois)

1. Ouvre le [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → onglet **Bot**.
2. Active **Privileged Gateway Intents → Message Content Intent** (indispensable pour lire le contenu des messages) et **Server Members Intent**.
3. Copie le **Bot Token**.
4. Invite le bot sur ton serveur Discord avec l'URL OAuth2 (scope `bot`) et les permissions :
   - `View Channels`
   - `Read Message History`
   - `Manage Roles` / `Manage Channels` (ou `Administrator` le temps de l'export — le bot ne fait que de la lecture).
5. Récupère l'**ID du serveur Discord** (active le *Mode Développeur* dans Discord → clic droit sur le serveur → *Copier l'identifiant du serveur*).

---

## Étape 1 — Exporter Discord en archive locale

> Les pièces jointes et avatars sont téléchargés localement immédiatement (les URLs signées Discord expirent après ~24 h).

```bash
export DISCORD_BOT_TOKEN="MTIz..."
export DISCORD_GUILD_ID="123456789012345678"

pnpm tsx tools/discord-migrator/cli.ts export \
  --out ./discord-backup
```

Options utiles :
- `--channels <id1,id2>` : tester d'abord sur 1 ou 2 salons.
- `--max-messages 500` : plafonner le nombre de messages récents par salon.
- `--max-file-mb 25` : taille max par pièce jointe téléchargée (défaut : `25`).
- `--skip-messages` : exporter uniquement structure, permissions et assets.
- `--skip-media` : ne pas télécharger les pièces jointes.
- `--skip-threads` : ignorer les threads/posts de forum.
- `--resume` : reprendre un export interrompu sans re-télécharger les salons déjà terminés.

Inspecter l'archive générée :

```bash
pnpm tsx tools/discord-migrator/cli.ts inspect --archive ./discord-backup
```

---

## Étape 2 — Importer l'archive vers Fluxer Jedi

### Récupérer ton token Fluxer
Connecte-toi à `https://fluxer.kayzi.fr` avec un compte **administrateur / propriétaire** (qui possède la permission `MANAGE_GUILD` sur le serveur cible), puis récupère ton token de session (dans les DevTools réseau sur n'importe quel appel `/api/v1/...`, header `Authorization`) ou un token bot administrateur.

### Simulation (`--dry-run`)

```bash
pnpm tsx tools/discord-migrator/cli.ts import \
  --archive ./discord-backup \
  --dry-run
```

### Lancer l'import réel

```bash
export FLUXER_URL="https://fluxer.kayzi.fr"
export FLUXER_TOKEN="ton_token_fluxer"

pnpm tsx tools/discord-migrator/cli.ts import \
  --archive ./discord-backup
```

Options utiles :
- `--target-guild-id <id>` : importer dans un serveur Fluxer existant au lieu d'en créer un nouveau.
- `--name "Mon Serveur"` : personnaliser le nom du serveur créé.
- `--skip-messages` : importer d'abord la structure + permissions + emojis/stickers, puis relancer **sans** `--skip-messages` pour importer l'historique ensuite (grâce à `import-state.json`, la reprise est automatique).
- `--channels <id1,id2>` : importer l'historique salon par salon.
- `--keep-webhooks` : ne pas supprimer les webhooks temporaires d'import en fin d'exécution.

---

## Comment les vraies dates sont conservées côté serveur

L'endpoint authentifié **`POST /api/v1/webhooks/:webhook_id/import`** (réservé aux comptes ayant `MANAGE_GUILD`) :
- encode la date exacte d'origine (`timestamp` + bits bas du Snowflake Discord `source_id`) dans l'ID Snowflake Fluxer du message (Fluxer et Discord partagent la même epoch `2015-01-01T00:00:00.000Z`),
- abaisse automatiquement `channel_state.created_bucket` (et empêche les nouveaux messages ultérieurs de l'écraser) pour que tout l'historique ancien reste consultable dans le scroll infini,
- restaure `edited_timestamp` et les messages épinglés silencieusement, sans spam de notifications ni pings (`allowed_mentions: {parse: []}`).
