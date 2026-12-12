// SPDX-License-Identifier: AGPL-3.0-or-later

export type NameplateKind = 'css' | 'image' | 'video';

export type NameplateAnimation = 'none' | 'shimmer' | 'aurora' | 'pulse' | 'wave' | 'cyber';

export const NAMEPLATE_KINDS = ['css', 'image', 'video'] as const satisfies ReadonlyArray<NameplateKind>;

export const NAMEPLATE_ANIMATIONS = [
	'none',
	'shimmer',
	'aurora',
	'pulse',
	'wave',
	'cyber',
] as const satisfies ReadonlyArray<NameplateAnimation>;

export const NAMEPLATE_ID_MAX_LENGTH = 128;
export const NAMEPLATE_NAME_MAX_LENGTH = 64;
export const NAMEPLATE_CATEGORY_MAX_LENGTH = 48;
export const NAMEPLATE_URL_MAX_LENGTH = 1024;
export const NAMEPLATE_MAX_CUSTOM_ITEMS = 1000;

export const NAMEPLATE_HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export interface NameplateDefinition {
	readonly id: string;
	readonly name: string;
	readonly category: string;
	readonly kind: NameplateKind;
	readonly builtin: boolean;
	readonly accent_color: string | null;
	readonly fade_mask: boolean;
	readonly colors?: ReadonlyArray<string>;
	readonly angle?: number;
	readonly animation?: NameplateAnimation;
	readonly asset_url?: string | null;
	readonly static_url?: string | null;
	readonly animated?: boolean;
	readonly created_by?: string;
	readonly created_at?: string;
}

export const BUILTIN_NAMEPLATES: ReadonlyArray<NameplateDefinition> = Object.freeze([
	{
		id: 'preset:jedi-holo',
		name: 'Jedi Holo',
		category: 'Jedi',
		kind: 'css',
		builtin: true,
		accent_color: '#38bdf8',
		fade_mask: true,
		colors: ['#0c4a6e', '#0284c7', '#38bdf8', '#a5f3fc'],
		angle: 115,
		animation: 'shimmer',
		animated: true,
	},
	{
		id: 'preset:saber-crimson',
		name: 'Saber Crimson',
		category: 'Jedi',
		kind: 'css',
		builtin: true,
		accent_color: '#ef4444',
		fade_mask: true,
		colors: ['#450a0a', '#b91c1c', '#ef4444', '#fca5a5'],
		angle: 120,
		animation: 'pulse',
		animated: true,
	},
	{
		id: 'preset:emerald-force',
		name: 'Emerald Force',
		category: 'Jedi',
		kind: 'css',
		builtin: true,
		accent_color: '#10b981',
		fade_mask: true,
		colors: ['#064e3b', '#059669', '#34d399', '#a7f3d0'],
		angle: 110,
		animation: 'aurora',
		animated: true,
	},
	{
		id: 'preset:nebula-aurora',
		name: 'Nebula Aurora',
		category: 'Cosmic',
		kind: 'css',
		builtin: true,
		accent_color: '#a855f7',
		fade_mask: true,
		colors: ['#1e1b4b', '#4f46e5', '#a855f7', '#ec4899'],
		angle: 125,
		animation: 'aurora',
		animated: true,
	},
	{
		id: 'preset:obsidian-violet',
		name: 'Obsidian Violet',
		category: 'Cosmic',
		kind: 'css',
		builtin: true,
		accent_color: '#8b5cf6',
		fade_mask: true,
		colors: ['#09090b', '#2e1065', '#7c3aed', '#c4b5fd'],
		angle: 130,
		animation: 'pulse',
		animated: true,
	},
	{
		id: 'preset:cyber-grid',
		name: 'Cyber Grid',
		category: 'Neon',
		kind: 'css',
		builtin: true,
		accent_color: '#06b6d4',
		fade_mask: true,
		colors: ['#0f172a', '#0891b2', '#6366f1', '#ec4899'],
		angle: 105,
		animation: 'cyber',
		animated: true,
	},
	{
		id: 'preset:sunset-drift',
		name: 'Sunset Drift',
		category: 'Warm',
		kind: 'css',
		builtin: true,
		accent_color: '#f97316',
		fade_mask: true,
		colors: ['#431407', '#ea580c', '#f43f5e', '#fbbf24'],
		angle: 118,
		animation: 'wave',
		animated: true,
	},
	{
		id: 'preset:golden-horizon',
		name: 'Golden Horizon',
		category: 'Warm',
		kind: 'css',
		builtin: true,
		accent_color: '#f59e0b',
		fade_mask: true,
		colors: ['#451a03', '#b45309', '#f59e0b', '#fde68a'],
		angle: 112,
		animation: 'shimmer',
		animated: true,
	},
	{
		id: 'preset:sakura-mist',
		name: 'Sakura Mist',
		category: 'Soft',
		kind: 'css',
		builtin: true,
		accent_color: '#f472b6',
		fade_mask: true,
		colors: ['#500724', '#be185d', '#f472b6', '#fbcfe8'],
		angle: 122,
		animation: 'wave',
		animated: true,
	},
	{
		id: 'preset:arctic-prism',
		name: 'Arctic Prism',
		category: 'Soft',
		kind: 'css',
		builtin: true,
		accent_color: '#60a5fa',
		fade_mask: true,
		colors: ['#0f172a', '#1d4ed8', '#60a5fa', '#e0f2fe'],
		angle: 115,
		animation: 'shimmer',
		animated: true,
	},
]);

const BUILTIN_NAMEPLATE_BY_ID: ReadonlyMap<string, NameplateDefinition> = new Map(
	BUILTIN_NAMEPLATES.map((item) => [item.id, item]),
);

export function isBuiltinNameplateId(id: string): boolean {
	return BUILTIN_NAMEPLATE_BY_ID.has(id);
}

const SAFE_EXTERNAL_URL_PATTERN = /^https?:\/\/([a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\])(?::\d{1,5})?(?:\/[^\s]*)?$/;

export function isSafeExternalNameplateUrl(rawUrl: string): boolean {
	const trimmed = rawUrl.trim();
	const match = SAFE_EXTERNAL_URL_PATTERN.exec(trimmed);
	if (!match) {
		return false;
	}
	const host = match[1].toLowerCase().replace(/^\[|\]$/g, '');
	if (
		!host ||
		host === 'localhost' ||
		host === '127.0.0.1' ||
		host === '0.0.0.0' ||
		host === '::1' ||
		host.endsWith('.local') ||
		host.endsWith('.internal') ||
		host.startsWith('10.') ||
		host.startsWith('192.168.') ||
		host.startsWith('169.254.')
	) {
		return false;
	}
	return host.includes('.');
}
