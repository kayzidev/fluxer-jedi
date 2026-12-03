// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdir, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export interface HttpRequestOptions {
	method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
	headers?: Record<string, string>;
	body?: string | FormData | null;
	maxRetries?: number;
}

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
	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		let response: Response;
		try {
			response = await fetch(url, {
				method: options.method ?? 'GET',
				headers: options.headers,
				body: options.body ?? undefined,
			});
		} catch (error) {
			if (attempt === maxRetries) {
				throw error;
			}
			await sleep(Math.min(15_000, 1000 * 2 ** attempt));
			continue;
		}

		if (response.status === 204) {
			await respectProactiveRateLimit(response);
			return undefined as T;
		}

		const text = await response.text();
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
): Promise<{downloaded: boolean; size: number; contentType: string | null}> {
	for (let attempt = 0; attempt <= 4; attempt++) {
		let response: Response;
		try {
			response = await fetch(url);
		} catch {
			if (attempt === 4) {
				return {downloaded: false, size: 0, contentType: null};
			}
			await sleep(1000 * 2 ** attempt);
			continue;
		}
		if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
			if (attempt === 4) {
				return {downloaded: false, size: 0, contentType: null};
			}
			await sleep(parseRetryDelayMs(response, '', attempt));
			continue;
		}
		if (!response.ok) {
			return {downloaded: false, size: 0, contentType: null};
		}
		const contentLength = Number(response.headers.get('content-length') ?? '0');
		if (maxBytes && Number.isFinite(contentLength) && contentLength > maxBytes) {
			return {downloaded: false, size: contentLength, contentType: response.headers.get('content-type')};
		}
		const buffer = Buffer.from(await response.arrayBuffer());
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
