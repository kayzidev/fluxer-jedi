#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later

import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {runDiscordClaimSync} from './claimSync.ts';
import {runDiscordExport, runDiscordMembersExport} from './discordExport.ts';
import {runFluxerImport} from './fluxerImport.ts';
import type {ExportManifest} from './types.ts';

function printUsage(): void {
	console.log(`
Fluxer Jedi — Outil de migration avancée Discord → Fluxer

Usage :
  pnpm tsx tools/discord-migrator/cli.ts export [options]
  pnpm tsx tools/discord-migrator/cli.ts export-members [options]
  pnpm tsx tools/discord-migrator/cli.ts import [options]
  pnpm tsx tools/discord-migrator/cli.ts sync-claims [options]
  pnpm tsx tools/discord-migrator/cli.ts inspect --archive <dossier>

Sous-commande "export" (Discord → archive locale) :
  --guild-id <id>                  ID du serveur Discord source (ou env DISCORD_GUILD_ID)
  --bot-token <token>              Token Bot Discord (ou env DISCORD_BOT_TOKEN)
  --out <dossier>                  Dossier de sortie de l'archive (défaut : ./discord-export)
  --channels <id1,id2,...>         Limiter l'export de messages/threads à certains salons
  --max-messages <n>               Plafond de messages récents par salon (défaut : illimité)
  --max-file-mb <n>                Taille max des pièces jointes téléchargées en Mo (défaut : 25)
  --skip-messages                  Exporter uniquement la structure, les permissions et les assets
  --skip-media                     Ne pas télécharger les pièces jointes ni avatars
  --skip-threads                   Ne pas exporter les threads/posts de forum
  --resume                         Ignorer les salons déjà exportés dans le dossier cible

Sous-commande "export-members" (membres, rôles et surnoms Discord → members.json) :
  --archive <dossier>              Dossier d'archive existant (défaut : ./discord-export, alias --out)
  --guild-id <id>                  ID du serveur Discord (défaut : lu depuis manifest.json ou DISCORD_GUILD_ID)
  --bot-token <token>              Token Bot Discord (ou env DISCORD_BOT_TOKEN, nécessite Server Members Intent)
  --skip-media                     Ne pas télécharger les avatars des membres

Sous-commande "import" (archive locale → Fluxer) :
  --archive <dossier>              Dossier d'archive produit par "export" (défaut : ./discord-export)
  --fluxer-url <url>               URL de l'instance Fluxer (ou env FLUXER_URL, ex. https://fluxer.kayzi.fr)
  --fluxer-token <token>           Token utilisateur admin ou bot Fluxer (ou env FLUXER_TOKEN)
  --target-guild-id <id>           Importer dans un serveur Fluxer existant au lieu d'en créer un
  --name <nom>                     Renommer le serveur à la création
  --channels <id1,id2,...>         Limiter l'import de messages/threads à certains salons Discord
  --skip-assets                    Ne pas importer icône, bannière, emojis, stickers ni icônes de rôles
  --skip-messages                  Importer uniquement structure, permissions et assets (sans messages)
  --skip-threads                   Ne pas importer les threads/posts de forum
  --include-managed-roles          Inclure les rôles gérés par des bots Discord
  --keep-webhooks                  Conserver les webhooks temporaires d'import après la fin
  --dry-run                        Afficher le plan sans rien modifier sur Fluxer

Sous-commande "sync-claims" (archive + import-state.json → récupération de comptes sur Fluxer) :
  --archive <dossier>              Dossier d'archive contenant import-state.json (défaut : ./discord-export)
  --fluxer-url <url>               URL de l'instance Fluxer (ou env FLUXER_URL)
  --fluxer-token <token>           Token utilisateur admin Fluxer (MANAGE_GUILD, ou env FLUXER_TOKEN)
  --target-guild-id <id>           Forcer l'ID du serveur Fluxer cible (défaut : lu depuis import-state.json)
  --include-bots                   Inclure les anciens comptes bots Discord
  --skip-avatars                   Ne pas envoyer les avatars locaux en base64 (utilise l'URL CDN Discord)
  --dry-run                        Afficher le résumé des profils sans rien envoyer à Fluxer

Sous-commande "inspect" :
  --archive <dossier>              Afficher le résumé d'une archive exportée
`);
}

interface ParsedArgs {
	command: string | null;
	flags: Record<string, string | boolean>;
}

function parseArgs(argv: Array<string>): ParsedArgs {
	const args = argv.slice(2);
	const command = args[0] && !args[0].startsWith('-') ? args[0] : null;
	const start = command ? 1 : 0;
	const flags: Record<string, string | boolean> = {};
	for (let i = start; i < args.length; i++) {
		const token = args[i];
		if (!token?.startsWith('--')) continue;
		const eqIdx = token.indexOf('=');
		if (eqIdx !== -1) {
			flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
			continue;
		}
		const key = token.slice(2);
		const next = args[i + 1];
		if (next !== undefined && !next.startsWith('--')) {
			flags[key] = next;
			i += 1;
		} else {
			flags[key] = true;
		}
	}
	return {command, flags};
}

function stringFlag(flags: Record<string, string | boolean>, key: string, envName?: string): string | undefined {
	const val = flags[key];
	if (typeof val === 'string' && val.trim().length > 0) return val.trim();
	if (envName && process.env[envName]?.trim()) return process.env[envName]?.trim();
	return undefined;
}

function boolFlag(flags: Record<string, string | boolean>, key: string): boolean {
	return flags[key] === true || flags[key] === 'true';
}

function parseChannelSet(raw: string | undefined): Set<string> | null {
	if (!raw) return null;
	const items = raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	return items.length > 0 ? new Set(items) : null;
}

async function main(): Promise<void> {
	const {command, flags} = parseArgs(process.argv);
	if (!command || boolFlag(flags, 'help') || command === 'help') {
		printUsage();
		return;
	}

	if (command === 'inspect') {
		const archiveDir = resolve(stringFlag(flags, 'archive') ?? './discord-export');
		const manifest = JSON.parse(await readFile(join(archiveDir, 'manifest.json'), 'utf8')) as ExportManifest;
		console.log(`Archive : ${archiveDir}`);
		console.log(`Serveur : ${manifest.sourceGuildName} (${manifest.sourceGuildId})`);
		console.log(`Exporté le : ${manifest.exportedAt}`);
		console.log(`Contenu :`);
		console.log(`  - Rôles : ${manifest.counts.roles}`);
		console.log(`  - Salons/catégories : ${manifest.counts.channels}`);
		console.log(`  - Threads : ${manifest.counts.threads}`);
		console.log(`  - Emojis : ${manifest.counts.emojis}`);
		console.log(`  - Stickers : ${manifest.counts.stickers}`);
		console.log(`  - Messages : ${manifest.counts.messages}`);
		console.log(`  - Pièces jointes : ${manifest.counts.attachments}`);
		console.log(`  - Utilisateurs connus : ${manifest.counts.users}`);
		return;
	}

	if (command === 'export') {
		const guildId = stringFlag(flags, 'guild-id', 'DISCORD_GUILD_ID');
		const botToken = stringFlag(flags, 'bot-token', 'DISCORD_BOT_TOKEN');
		if (!guildId || !botToken) {
			console.error('Erreur : --guild-id (ou DISCORD_GUILD_ID) et --bot-token (ou DISCORD_BOT_TOKEN) sont requis.');
			process.exitCode = 1;
			return;
		}
		const outDir = resolve(stringFlag(flags, 'out') ?? './discord-export');
		const maxMessagesRaw = stringFlag(flags, 'max-messages');
		const maxFileMbRaw = stringFlag(flags, 'max-file-mb');

		const manifest = await runDiscordExport({
			botToken,
			guildId,
			outDir,
			skipMessages: boolFlag(flags, 'skip-messages'),
			skipMedia: boolFlag(flags, 'skip-media'),
			skipThreads: boolFlag(flags, 'skip-threads'),
			maxMessagesPerChannel: maxMessagesRaw ? Number(maxMessagesRaw) : null,
			maxFileMb: maxFileMbRaw ? Number(maxFileMbRaw) : 25,
			onlyChannels: parseChannelSet(stringFlag(flags, 'channels')),
			resume: boolFlag(flags, 'resume'),
		});
		console.log('Résumé :', JSON.stringify(manifest.counts));
		return;
	}

	if (command === 'export-members') {
		const outDir = resolve(stringFlag(flags, 'archive') ?? stringFlag(flags, 'out') ?? './discord-export');
		let guildId = stringFlag(flags, 'guild-id', 'DISCORD_GUILD_ID');
		if (!guildId) {
			const manifestPath = join(outDir, 'manifest.json');
			if (existsSync(manifestPath)) {
				const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as ExportManifest;
				guildId = manifest.sourceGuildId;
			}
		}
		const botToken = stringFlag(flags, 'bot-token', 'DISCORD_BOT_TOKEN');
		if (!guildId || !botToken) {
			console.error(
				'Erreur : --bot-token (ou DISCORD_BOT_TOKEN) et --guild-id (ou manifest.json dans --archive) sont requis.',
			);
			process.exitCode = 1;
			return;
		}
		await runDiscordMembersExport({
			botToken,
			guildId,
			outDir,
			skipMedia: boolFlag(flags, 'skip-media'),
		});
		return;
	}

	if (command === 'import') {
		const fluxerUrl = stringFlag(flags, 'fluxer-url', 'FLUXER_URL');
		const token = stringFlag(flags, 'fluxer-token', 'FLUXER_TOKEN');
		const archiveDir = resolve(stringFlag(flags, 'archive') ?? './discord-export');
		const dryRun = boolFlag(flags, 'dry-run');

		if (!dryRun && (!fluxerUrl || !token)) {
			console.error('Erreur : --fluxer-url (ou FLUXER_URL) et --fluxer-token (ou FLUXER_TOKEN) sont requis.');
			process.exitCode = 1;
			return;
		}

		await runFluxerImport({
			fluxerUrl: fluxerUrl ?? 'https://fluxer.kayzi.fr',
			token: token ?? '',
			archiveDir,
			targetGuildId: stringFlag(flags, 'target-guild-id') ?? null,
			guildNameOverride: stringFlag(flags, 'name') ?? null,
			skipAssets: boolFlag(flags, 'skip-assets'),
			skipMessages: boolFlag(flags, 'skip-messages'),
			skipThreads: boolFlag(flags, 'skip-threads'),
			keepWebhooks: boolFlag(flags, 'keep-webhooks'),
			includeManagedRoles: boolFlag(flags, 'include-managed-roles'),
			onlyChannels: parseChannelSet(stringFlag(flags, 'channels')),
			dryRun,
		});
		return;
	}

	if (command === 'sync-claims') {
		const fluxerUrl = stringFlag(flags, 'fluxer-url', 'FLUXER_URL');
		const token = stringFlag(flags, 'fluxer-token', 'FLUXER_TOKEN');
		const archiveDir = resolve(stringFlag(flags, 'archive') ?? './discord-export');
		const dryRun = boolFlag(flags, 'dry-run');

		if (!dryRun && (!fluxerUrl || !token)) {
			console.error('Erreur : --fluxer-url (ou FLUXER_URL) et --fluxer-token (ou FLUXER_TOKEN) sont requis.');
			process.exitCode = 1;
			return;
		}

		await runDiscordClaimSync({
			archiveDir,
			fluxerUrl: fluxerUrl ?? 'https://fluxer.kayzi.fr',
			token: token ?? '',
			targetGuildId: stringFlag(flags, 'target-guild-id') ?? null,
			includeBots: boolFlag(flags, 'include-bots'),
			skipAvatars: boolFlag(flags, 'skip-avatars'),
			dryRun,
		});
		return;
	}

	console.error(`Sous-commande inconnue : ${command}`);
	printUsage();
	process.exitCode = 1;
}

main().catch((error: unknown) => {
	console.error('[discord-migrator] Erreur fatale :', error);
	process.exitCode = 1;
});
