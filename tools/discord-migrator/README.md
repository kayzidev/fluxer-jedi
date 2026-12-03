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

## Étape 3 — Permettre aux membres de récupérer leurs messages, rôles et profil

Une fois l'import terminé (et le provider OAuth **Discord** activé dans l'interface admin Fluxer), tu peux activer la **récupération en 1 clic** pour tous les membres qui arrivent depuis Discord :

### 3a. Exporter les rôles et surnoms actuels des membres Discord (recommandé)

Si tu veux aussi restaurer leurs **rôles Discord** et leur **surnom de serveur** (en plus de leurs messages, pseudo global et avatar), exporte `members.json` dans ton dossier d'archive existant :

```bash
export DISCORD_BOT_TOKEN="MTIz..."

pnpm tsx tools/discord-migrator/cli.ts export-members \
  --archive ./discord-backup
```

> L'ID du serveur Discord est automatiquement lu depuis `manifest.json` (surchargeable via `--guild-id`). Le bot doit avoir **Server Members Intent** activé.

### 3b. Synchroniser les données de récupération vers Fluxer

Cette commande lit `import-state.json`, `users.json`, `members.json` (si présent) et `messages/*.jsonl` pour enregistrer le mapping sécurisé sur Fluxer :

```bash
export FLUXER_URL="https://fluxer.kayzi.fr"
export FLUXER_TOKEN="ton_token_fluxer"

# Vérifier d'abord sans rien envoyer :
pnpm tsx tools/discord-migrator/cli.ts sync-claims \
  --archive ./discord-backup \
  --dry-run

# Envoyer vers Fluxer :
pnpm tsx tools/discord-migrator/cli.ts sync-claims \
  --archive ./discord-backup
```

Dès qu'un ami rejoint le serveur sur Fluxer :
1. Un bandeau en haut du serveur lui propose de **lier son compte Discord** (OAuth2 vérifié).
2. Dès Discord lié, il clique sur **Récupérer mon compte** et choisit ce qu'il veut restaurer :
   - réattribution de tous ses **anciens messages importés** sur son vrai compte Fluxer (cliquable, modifiable, supprimable),
   - restauration de ses **rôles** sur le serveur,
   - restauration de son **surnom serveur**, **nom d'affichage** et **avatar**.

---

## Comment les vraies dates sont conservées côté serveur

L'endpoint authentifié **`POST /api/v1/webhooks/:webhook_id/import`** (réservé aux comptes ayant `MANAGE_GUILD`) :
- encode la date exacte d'origine (`timestamp` + bits bas du Snowflake Discord `source_id`) dans l'ID Snowflake Fluxer du message (Fluxer et Discord partagent la même epoch `2015-01-01T00:00:00.000Z`),
- abaisse automatiquement `channel_state.created_bucket` (et empêche les nouveaux messages ultérieurs de l'écraser) pour que tout l'historique ancien reste consultable dans le scroll infini,
- restaure `edited_timestamp` et les messages épinglés silencieusement, sans spam de notifications ni pings (`allowed_mentions: {parse: []}`).
