// SPDX-License-Identifier: AGPL-3.0-or-later

import {z} from 'zod';

export const AvatarDecorationId = z.string().regex(/^[a-f0-9]{32}$/);

const AvatarDecorationEntry = z.object({
	id: AvatarDecorationId,
	name: z.string().min(1).max(100),
	category: z.string().min(1).max(100),
	animated: z.boolean(),
});

export const AvatarDecorationImport = z.object({
	items: z
		.array(AvatarDecorationEntry)
		.max(1000)
		.refine(
			(items) => new Set(items.map((item) => item.id)).size === items.length,
			'Avatar decoration IDs must be unique',
		),
});
export type AvatarDecorationImport = z.infer<typeof AvatarDecorationImport>;

export const AvatarDecorationCatalog = z.object({
	items: z.array(AvatarDecorationEntry.extend({image_url: z.string(), animated_url: z.string().nullable()})),
});
export type AvatarDecorationCatalog = z.infer<typeof AvatarDecorationCatalog>;

export const ImportAvatarDecorationsResponse = z.object({
	imported: z.number().int().min(0),
	updated: z.number().int().min(0),
	total: z.number().int().min(0),
	catalog: AvatarDecorationCatalog,
});
export type ImportAvatarDecorationsResponse = z.infer<typeof ImportAvatarDecorationsResponse>;
