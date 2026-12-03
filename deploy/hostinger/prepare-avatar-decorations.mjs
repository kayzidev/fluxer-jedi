// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const origin = 'https://elwey.fr';
const signature = Buffer.from('89504e470d0a1a0a', 'hex');
const maxBytes = 32 * 1024 * 1024;

function getStillPng(file) {
	if (file.length < 45 || !file.subarray(0, 8).equals(signature)) throw new Error('Invalid PNG');
	let animated = false;
	let hasImageData = false;
	const chunks = [signature];
	for (let offset = 8; offset + 12 <= file.length; ) {
		const length = file.readUInt32BE(offset);
		const type = file.toString('ascii', offset + 4, offset + 8);
		const end = offset + length + 12;
		if (end > file.length) break;
		if (type === 'acTL') animated = true;
		if (type === 'IDAT') hasImageData = true;
		if (!['acTL', 'fcTL', 'fdAT'].includes(type)) chunks.push(file.subarray(offset, end));
		if (type === 'IEND' && hasImageData && end === file.length) {
			return {animated, still: animated ? Buffer.concat(chunks) : file};
		}
		offset = end;
	}
	throw new Error('Invalid PNG chunk stream');
}

async function download(path) {
	const response = await fetch(`${origin}${path}`, {redirect: 'error', signal: AbortSignal.timeout(45_000)});
	if (!response.ok) throw new Error(`Elwey HTTP ${response.status}`);
	if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('Elwey response is too large');
	const chunks = [];
	let length = 0;
	for await (const chunk of response.body) {
		length += chunk.length;
		if (length > maxBytes) throw new Error('Elwey response is too large');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks, length);
}

async function save(path, data) {
	await writeFile(`${path}.part`, data);
	await rename(`${path}.part`, path);
}

async function prepare(source, out) {
	const id = source.asset.replace(/^a_/, '');
	if (!/^(a_)?[a-f0-9]{32}$/.test(source.asset)) throw new Error('Invalid Elwey asset ID');
	const pngPath = join(out, `${id}.png`);
	const animationPath = join(out, `${id}.apng`);
	const sourceFile = await readFile(animationPath).catch((error) => {
		if (error.code !== 'ENOENT') throw error;
		return null;
	});
	const file = sourceFile ?? (await download(`/assets/collectibles/avatar_decorations/${source.asset}.png`));
	const {animated, still} = getStillPng(file);
	await save(pngPath, still);
	if (animated && !sourceFile) await save(animationPath, file);
	return {
		id,
		name: (source.displayName?.trim() || source.asset).slice(0, 100),
		category: (source.category?.trim() || 'Elwey').slice(0, 100),
		animated,
	};
}

async function main() {
	if (process.argv.length !== 3) throw new Error('Usage: node prepare-avatar-decorations.mjs <output-directory>');
	const output = resolve(process.argv[2]);
	await mkdir(output, {recursive: true, mode: 0o700});
	const catalog = JSON.parse((await download('/api/collectibles')).toString('utf8'));
	const source = catalog.categories.find((category) => category.id === 'avatar_decorations')?.items;
	if (!source?.length || source.length > 1000) throw new Error('Unexpected Elwey avatar decoration catalog');
	const groups = new Map();
	for (const collection of catalog.collections ?? []) {
		for (const item of collection.items ?? []) {
			if (!groups.has(item.asset)) groups.set(item.asset, collection.nameEn || collection.name);
		}
	}
	const items = [];
	for (let index = 0; index < source.length; index += 5) {
		const batch = source.slice(index, index + 5);
		items.push(
			...(await Promise.all(batch.map((item) => prepare({...item, category: groups.get(item.asset)}, output)))),
		);
		if (items.length % 50 === 0 || items.length === source.length) console.log(`${items.length}/${source.length}`);
	}
	if (new Set(items.map((item) => item.id)).size !== items.length) throw new Error('Duplicate avatar decoration IDs');
	await save(join(output, 'catalog.json'), JSON.stringify({items}));
}

main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
