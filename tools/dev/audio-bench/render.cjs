// SPDX-License-Identifier: AGPL-3.0-or-later

// Passe chaque entrée de work/seg/ dans les débruiteurs de l'app (OfflineAudioContext de Chromium).
// Usage : node render.cjs [variante,...] [entrée,...]   (par défaut : toutes les variantes, entrée « direct »)
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {startServer} = require('./server.cjs');

const WORK = process.env.AUDIO_BENCH_WORK ?? path.join(__dirname, 'work');
const VARIANTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'variants.json')));

(async () => {
	const names = process.argv[2] ? process.argv[2].split(',') : Object.keys(VARIANTS).filter((name) => name !== 'none');
	const inputs = process.argv[3] ? process.argv[3].split(',') : ['direct'];
	const segments = fs.readdirSync(path.join(WORK, 'seg')).filter((file) => file.endsWith('.f32'));
	fs.mkdirSync(path.join(WORK, 'render'), {recursive: true});
	const {server, origin} = await startServer();
	const browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
	const page = await browser.newPage();
	page.on('console', (message) => {
		if (message.type() === 'error') console.error('[page]', message.text());
	});
	await page.goto(`${origin}/web/render.html`);
	for (const name of names) {
		const variant = VARIANTS[name];
		if (!variant) throw new Error(`variante inconnue : ${name}`);
		for (const file of segments) {
			const [input, stimulus] = file.replace('.f32', '').split('__');
			if (!inputs.includes(input)) continue;
			const out = path.join(WORK, 'render', `${input}__${name}__${stimulus}.f32`);
			if (fs.existsSync(out)) continue;
			const samples = fs.readFileSync(path.join(WORK, 'seg', file)).toString('base64');
			const rendered = await page.evaluate(([audio, config]) => window.render(audio, config), [samples, variant]);
			fs.writeFileSync(out, Buffer.from(rendered, 'base64'));
			console.log(path.basename(out));
		}
	}
	await browser.close();
	server.close();
})().catch((error) => {
	console.error(error);
	process.exit(1);
});
