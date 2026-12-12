#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Vérifie que les fonctionnalités propres au fork ont survécu à une fusion upstream.
// Usage : node tools/upstream-sync/check-fork-features.mjs [--json]
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const manifest = JSON.parse(readFileSync(join(root, 'docs/fork/fork-features.json'), 'utf8'));
const problems = [];

for (const [name, feature] of Object.entries(manifest.features)) {
	for (const path of feature.owned ?? []) {
		if (!existsSync(join(root, path))) problems.push(`[${name}] fichier/dossier du fork manquant : ${path}`);
	}
	for (const {file, pattern} of feature.hooks ?? []) {
		const full = join(root, file);
		if (!existsSync(full)) {
			problems.push(`[${name}] fichier upstream patché disparu : ${file}`);
			continue;
		}
		const flags = pattern.startsWith('(?i)') ? 'i' : '';
		const regex = new RegExp(pattern.replace(/^\(\?i\)/, ''), flags);
		if (!regex.test(readFileSync(full, 'utf8'))) {
			problems.push(`[${name}] branchement perdu dans ${file} (motif /${pattern}/ introuvable)`);
		}
	}
}

if (problems.length > 0) {
	console.error(`❌ ${problems.length} problème(s) sur les features du fork :`);
	for (const p of problems) console.error(`  - ${p}`);
	process.exit(1);
}
console.log(`✅ ${Object.keys(manifest.features).length} features du fork présentes et branchées.`);
