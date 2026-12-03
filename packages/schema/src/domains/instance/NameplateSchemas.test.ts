// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	BUILTIN_NAMEPLATES,
	isBuiltinNameplateId,
	isSafeExternalNameplateUrl,
} from '@fluxer/constants/src/NameplateConstants';
import {CreateNameplateRequest, UpdateNameplateRequest} from '@fluxer/schema/src/domains/instance/NameplateSchemas';
import {describe, expect, it} from 'vitest';

describe('NameplateConstants and NameplateSchemas', () => {
	it('exposes unique built-in nameplate presets with valid CSS definitions', () => {
		const ids = new Set<string>();
		for (const item of BUILTIN_NAMEPLATES) {
			expect(ids.has(item.id)).toBe(false);
			ids.add(item.id);
			expect(isBuiltinNameplateId(item.id)).toBe(true);
			expect(item.kind).toBe('css');
			expect(item.colors && item.colors.length >= 2).toBe(true);
		}
		expect(isBuiltinNameplateId('custom:12345')).toBe(false);
	});

	it('rejects private/unsafe URLs for external nameplate assets', () => {
		expect(isSafeExternalNameplateUrl('https://elwey.fr/assets/collectibles/nameplates/bloodweb/1/static.png')).toBe(
			true,
		);
		expect(isSafeExternalNameplateUrl('javascript:alert(1)')).toBe(false);
		expect(isSafeExternalNameplateUrl('http://localhost:8080/test.png')).toBe(false);
		expect(isSafeExternalNameplateUrl('http://127.0.0.1/test.png')).toBe(false);
		expect(isSafeExternalNameplateUrl('data:image/png;base64,AAAA')).toBe(false);
	});

	it('validates CSS, image, and video nameplate creation payloads', () => {
		const cssResult = CreateNameplateRequest.safeParse({
			name: 'Jedi Custom',
			category: 'Jedi',
			kind: 'css',
			colors: ['#0c4a6e', '#38bdf8'],
			angle: 120,
			animation: 'shimmer',
			accent_color: '#38bdf8',
			fade_mask: true,
		});
		expect(cssResult.success).toBe(true);

		const imageUrlResult = CreateNameplateRequest.safeParse({
			name: 'Bloodweb',
			category: 'Dead by Daylight',
			kind: 'image',
			asset_url: 'https://elwey.fr/assets/collectibles/nameplates/bloodweb/1556803113887989800/static.png',
			accent_color: '#ef4444',
			fade_mask: false,
		});
		expect(imageUrlResult.success).toBe(true);

		const videoResult = CreateNameplateRequest.safeParse({
			name: 'Bloodweb Animated',
			category: 'Dead by Daylight',
			kind: 'video',
			asset_url: 'https://example.com/nameplates/bloodweb/asset.webm',
			static_url: 'https://example.com/nameplates/bloodweb/static.png',
			accent_color: '#ef4444',
			fade_mask: false,
		});
		expect(videoResult.success).toBe(true);
	});

	it('rejects incomplete or invalid creation and update payloads', () => {
		expect(
			CreateNameplateRequest.safeParse({
				name: 'Broken CSS',
				kind: 'css',
				colors: ['#123456'],
			}).success,
		).toBe(false);

		expect(
			CreateNameplateRequest.safeParse({
				name: 'Missing Image',
				kind: 'image',
			}).success,
		).toBe(false);

		expect(
			CreateNameplateRequest.safeParse({
				name: 'Missing Video URL',
				kind: 'video',
			}).success,
		).toBe(false);

		expect(
			UpdateNameplateRequest.safeParse({
				accent_color: 'not-a-hex-color',
			}).success,
		).toBe(false);
	});
});
