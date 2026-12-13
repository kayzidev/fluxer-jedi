// SPDX-License-Identifier: AGPL-3.0-or-later

// Capture le fichier maître à travers le micro factice de Chromium, avec le traitement WebRTC choisi.
// Usage : node capture.cjs <nom> <echoCancellation 0|1> <noiseSuppression 0|1> <autoGainControl 0|1>
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {startServer} = require('./server.cjs');

const WORK = process.env.AUDIO_BENCH_WORK ?? path.join(__dirname, 'work');

(async () => {
	const [name, ec, ns, agc] = process.argv.slice(2);
	if (!name) throw new Error('usage: node capture.cjs <nom> <ec> <ns> <agc>');
	const master = JSON.parse(fs.readFileSync(path.join(WORK, 'stimuli/master.json')));
	// deux boucles du fichier maître : la seconde sert à la mesure, une fois l'AGC stabilisé
	const seconds = Math.ceil((2 * master.total) / 48000) + 3;
	const {server, origin} = await startServer();
	const browser = await chromium.launch({
		args: [
			'--use-fake-ui-for-media-stream',
			'--use-fake-device-for-media-stream',
			`--use-file-for-fake-audio-capture=${path.join(WORK, 'stimuli/master.wav')}`,
			'--autoplay-policy=no-user-gesture-required',
		],
	});
	const page = await browser.newPage();
	fs.mkdirSync(path.join(WORK, 'capture'), {recursive: true});
	const fd = fs.openSync(path.join(WORK, `capture/${name}.f32`), 'w');
	await page.exposeFunction('pushChunk', (b64) => fs.writeSync(fd, Buffer.from(b64, 'base64')));
	await page.goto(`${origin}/web/capture.html`);
	const settings = await page.evaluate(
		([config, duration]) => window.runCapture(config, duration),
		[{ec: ec === '1', ns: ns === '1', agc: agc === '1'}, seconds],
	);
	fs.closeSync(fd);
	fs.writeFileSync(path.join(WORK, `capture/${name}.json`), JSON.stringify(settings));
	console.log(name, JSON.stringify(settings));
	await browser.close();
	server.close();
})().catch((error) => {
	console.error(error);
	process.exit(1);
});
