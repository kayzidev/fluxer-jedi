// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdir, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export interface HttpRequestOptions {
	method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
	headers?: Record<string, string>;
	body?: string | FormData | null;
	maxRetries?: number;
	timeoutMs?: number;
}

interface DownloadOptions {
	maxRetries?: number;
	timeoutMs?: number;
}

const DEFAULT_JSON_TIMEOUT_MS = 60_000;
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 120_000;

export class HttpError extends Error {
	readonly status: number;
	readonly url: string;
	readonly body: string;

	constructor(status: number, url: string, body: string) {
		super(`HTTP ${status} on ${url}: ${body.slice(0, 400)}`);
		this.name = 'HttpError';
		this.status = status;
		this.url = url;
		this.body = body;
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function describeNetworkError(error: unknown): string {
	if (error instanceof Error) {
		const cause = (error as Error & {cause?: unknown}).cause;
		if (cause instanceof Error && cause.message) {
			return `${error.message} (${cause.message})`;
		}
		return error.message;
	}
	return String(error);
}

function parseRetryDelayMs(response: Response, bodyText: string, attempt: number): number {
	const retryAfterHeader = response.headers.get('retry-after');
	if (retryAfterHeader) {
		const seconds = Number(retryAfterHeader);
		if (Number.isFinite(seconds) && seconds > 0) {
			return Math.ceil(seconds * 1000) + 250;
		}
	}
	const resetAfterHeader = response.headers.get('x-ratelimit-reset-after');
	if (resetAfterHeader) {
		const seconds = Number(resetAfterHeader);
		if (Number.isFinite(seconds) && seconds > 0) {
			return Math.ceil(seconds * 1000) + 250;
		}
	}
	try {
		const parsed = JSON.parse(bodyText) as {retry_after?: number};
		if (typeof parsed.retry_after === 'number' && Number.isFinite(parsed.retry_after)) {
			return Math.ceil(parsed.retry_after * 1000) + 250;
		}
	} catch {
		// Fall through to exponential backoff
	}
	return Math.min(30_000, 1000 * 2 ** attempt);
}

async function respectProactiveRateLimit(response: Response): Promise<void> {
	const remaining = response.headers.get('x-ratelimit-remaining');
	const resetAfter = response.headers.get('x-ratelimit-reset-after');
	if (remaining === '0' && resetAfter) {
		const seconds = Number(resetAfter);
		if (Number.isFinite(seconds) && seconds > 0 && seconds < 120) {
			await sleep(Math.ceil(seconds * 1000) + 150);
		}
	}
}

export async function requestJson<T>(url: string, options: HttpRequestOptions = {}): Promise<T> {
	const maxRetries = options.maxRetries ?? 6;
	const timeoutMs = options.timeoutMs ?? DEFAULT_JSON_TIMEOUT_MS;
	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		let response: Response;
		let text = '';
		try {
			response = await fetch(url, {
				method: options.method ?? 'GET',
				headers: options.headers,
				body: options.body ?? undefined,
				signal: AbortSignal.timeout(timeoutMs),
			});
			if (response.status === 204) {
				await respectProactiveRateLimit(response);
				return undefined as T;
			}
			text = await response.text();
		} catch (error) {
			if (attempt === maxRetries) {
				throw error;
			}
			const delayMs = Math.min(15_000, 1000 * 2 ** attempt);
			console.warn(
				`[http] Erreur réseau sur ${url} (tentative ${attempt + 1}/${maxRetries + 1}) : ${describeNetworkError(error)} — nouvelle tentative dans ${delayMs} ms`,
			);
			await sleep(delayMs);
			continue;
		}

		if (response.status === 429) {
			if (attempt === maxRetries) {
				throw new HttpError(response.status, url, text);
			}
			const delayMs = parseRetryDelayMs(response, text, attempt);
			await sleep(delayMs);
			continue;
		}

		if (response.status >= 500 && response.status < 600 && attempt < maxRetries) {
			await sleep(Math.min(20_000, 1000 * 2 ** attempt));
			continue;
		}

		if (!response.ok) {
			throw new HttpError(response.status, url, text);
		}

		await respectProactiveRateLimit(response);
		if (!text.trim()) {
			return undefined as T;
		}
		return JSON.parse(text) as T;
	}
	throw new Error(`Exhausted retries for ${url}`);
}

export async function downloadToFile(
	url: string,
	targetPath: string,
	maxBytes?: number,
	options: DownloadOptions = {},
): Promise<{downloaded: boolean; size: number; contentType: string | null}> {
	const maxRetries = options.maxRetries ?? 5;
	const timeoutMs = options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		let response: Response;
		let buffer: Buffer;
		try {
			response = await fetch(url, {signal: AbortSignal.timeout(timeoutMs)});
			if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
				await response.body?.cancel();
				if (attempt === maxRetries) {
					return {downloaded: false, size: 0, contentType: null};
				}
				await sleep(parseRetryDelayMs(response, '', attempt));
				continue;
			}
			if (!response.ok) {
				await response.body?.cancel();
				return {downloaded: false, size: 0, contentType: null};
			}
			const contentLength = Number(response.headers.get('content-length') ?? '0');
			if (maxBytes && Number.isFinite(contentLength) && contentLength > maxBytes) {
				await response.body?.cancel();
				return {downloaded: false, size: contentLength, contentType: response.headers.get('content-type')};
			}
			buffer = Buffer.from(await response.arrayBuffer());
		} catch (error) {
			if (attempt === maxRetries) {
				console.warn(
					`[http] Téléchargement ignoré après ${maxRetries + 1} tentatives (${targetPath}) : ${describeNetworkError(error)}`,
				);
				return {downloaded: false, size: 0, contentType: null};
			}
			const delayMs = Math.min(15_000, 1000 * 2 ** attempt);
			console.warn(
				`[http] Connexion interrompue pendant le téléchargement (${targetPath}, tentative ${attempt + 1}/${maxRetries + 1}) : ${describeNetworkError(error)} — reprise dans ${delayMs} ms`,
			);
			await sleep(delayMs);
			continue;
		}

		if (maxBytes && buffer.byteLength > maxBytes) {
			return {downloaded: false, size: buffer.byteLength, contentType: response.headers.get('content-type')};
		}
		await mkdir(dirname(targetPath), {recursive: true});
		await writeFile(targetPath, buffer);
		return {
			downloaded: true,
			size: buffer.byteLength,
			contentType: response.headers.get('content-type'),
		};
	}
	return {downloaded: false, size: 0, contentType: null};
}
