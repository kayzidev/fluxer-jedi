// SPDX-License-Identifier: AGPL-3.0-or-later

// Petit serveur statique local : pages du banc + vrais worklets et modèles de l'app.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '../../..');
const APP_NS = path.join(REPO, 'fluxer_app/src/features/voice/utils/noise_suppression');
const ROUTES = {
	'/web/': path.join(__dirname, 'web'),
	'/sapphi/': path.join(REPO, 'fluxer_app/node_modules/@sapphi-red/web-noise-suppressor/dist'),
	'/app-ns/': APP_NS,
	'/stimuli/': path.join(process.env.AUDIO_BENCH_WORK ?? path.join(__dirname, 'work'), 'stimuli'),
};
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm'};

function resolve(url) {
	const pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
	for (const [prefix, root] of Object.entries(ROUTES)) {
		if (!pathname.startsWith(prefix)) continue;
		const file = path.resolve(root, pathname.slice(prefix.length));
		if (file.startsWith(root + path.sep)) return file;
	}
	return null;
}

function startServer() {
	const server = http.createServer((req, res) => {
		const file = resolve(req.url);
		if (!file || !fs.existsSync(file)) {
			res.writeHead(404).end();
			return;
		}
		res.writeHead(200, {'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream'});
		fs.createReadStream(file).pipe(res);
	});
	return new Promise((done) =>
		server.listen(0, '127.0.0.1', () => done({server, origin: `http://127.0.0.1:${server.address().port}`})),
	);
}

module.exports = {startServer};
