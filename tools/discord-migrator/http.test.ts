// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, it} from 'node:test';
import {downloadToFile, requestJson} from './http.ts';

async function withHttpServer(
	handler: Parameters<typeof createServer>[0],
	run: (baseUrl: string) => Promise<void>,
): Promise<void> {
	const server = createServer(handler);
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const {port} = server.address() as AddressInfo;
	try {
		await run(`http://127.0.0.1:${port}`);
	} finally {
		await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
	}
}

describe('discord-migrator http resilience', () => {
	it('retries requestJson when the remote peer closes the socket mid-body', async () => {
		let attempts = 0;
		await withHttpServer(
			(_req, res) => {
				attempts += 1;
				if (attempts === 1) {
					res.writeHead(200, {'Content-Type': 'application/json', 'Content-Length': '64'});
					res.flushHeaders();
					res.write('{"partial":true');
					setTimeout(() => res.socket?.destroy(), 15);
					return;
				}
				const payload = JSON.stringify({ok: true, attempts});
				res.writeHead(200, {
					'Content-Type': 'application/json',
					'Content-Length': String(Buffer.byteLength(payload)),
				});
				res.end(payload);
			},
			async (baseUrl) => {
				const result = await requestJson<{ok: boolean; attempts: number}>(`${baseUrl}/messages`, {
					maxRetries: 2,
					timeoutMs: 5000,
				});
				assert.deepEqual(result, {ok: true, attempts: 2});
			},
		);
	});

	it('retries downloadToFile when the remote peer drops the stream mid-body', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'fluxer-migrator-http-'));
		let attempts = 0;
		try {
			await withHttpServer(
				(_req, res) => {
					attempts += 1;
					if (attempts === 1) {
						res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': '1024'});
						res.flushHeaders();
						res.write('truncated-chunk');
						setTimeout(() => res.socket?.destroy(), 15);
						return;
					}
					const body = Buffer.from('complete-attachment-payload');
					res.writeHead(200, {
						'Content-Type': 'application/octet-stream',
						'Content-Length': String(body.byteLength),
					});
					res.end(body);
				},
				async (baseUrl) => {
					const targetPath = join(dir, 'attachment.bin');
					const result = await downloadToFile(`${baseUrl}/file.bin`, targetPath, 1024 * 1024, {
						maxRetries: 2,
						timeoutMs: 5000,
					});
					assert.equal(result.downloaded, true);
					assert.equal(result.size, 27);
					assert.equal(await readFile(targetPath, 'utf8'), 'complete-attachment-payload');
					assert.equal(attempts, 2);
				},
			);
		} finally {
			await rm(dir, {recursive: true, force: true});
		}
	});

	it('returns downloaded=false instead of throwing when every download attempt drops mid-body', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'fluxer-migrator-http-'));
		try {
			await withHttpServer(
				(_req, res) => {
					res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': '1024'});
					res.flushHeaders();
					res.write('partial');
					setTimeout(() => res.socket?.destroy(), 15);
				},
				async (baseUrl) => {
					const targetPath = join(dir, 'broken.bin');
					const result = await downloadToFile(`${baseUrl}/broken.bin`, targetPath, 1024 * 1024, {
						maxRetries: 1,
						timeoutMs: 5000,
					});
					assert.equal(result.downloaded, false);
				},
			);
		} finally {
			await rm(dir, {recursive: true, force: true});
		}
	});
});
