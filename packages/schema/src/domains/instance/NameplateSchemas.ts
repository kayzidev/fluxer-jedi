// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	isSafeExternalNameplateUrl,
	NAMEPLATE_ANIMATIONS,
	NAMEPLATE_CATEGORY_MAX_LENGTH,
	NAMEPLATE_HEX_COLOR_PATTERN,
	NAMEPLATE_ID_MAX_LENGTH,
	NAMEPLATE_KINDS,
	NAMEPLATE_NAME_MAX_LENGTH,
	NAMEPLATE_URL_MAX_LENGTH,
} from '@fluxer/constants/src/NameplateConstants';
import {createBase64ImageType} from '@fluxer/schema/src/primitives/FileValidators';
import {createStringType, SnowflakeStringType} from '@fluxer/schema/src/primitives/SchemaPrimitives';
import {z} from 'zod';

const NameplateHexColorSchema = z
	.string()
	.regex(NAMEPLATE_HEX_COLOR_PATTERN, 'Color must be a 6-digit hex code like #38bdf8');

const NameplateExternalUrlSchema = z
	.string()
	.trim()
	.min(1)
	.max(NAMEPLATE_URL_MAX_LENGTH)
	.refine(isSafeExternalNameplateUrl, 'URL must be a valid public http(s) URL');

export const NameplateIdType = createStringType(1, NAMEPLATE_ID_MAX_LENGTH).describe(
	'Identifier of the member list nameplate style',
);

export const NameplateIdParam = z.object({
	nameplate_id: NameplateIdType,
});

export const NameplateKindSchema = z.enum(NAMEPLATE_KINDS);

export const NameplateAnimationSchema = z.enum(NAMEPLATE_ANIMATIONS);

export const NameplateDefinitionSchema = z.object({
	id: NameplateIdType,
	name: createStringType(1, NAMEPLATE_NAME_MAX_LENGTH).describe('Display name of the nameplate style'),
	category: createStringType(1, NAMEPLATE_CATEGORY_MAX_LENGTH).describe('Category label used to group nameplates'),
	kind: NameplateKindSchema.describe('Rendering kind of the nameplate: css, image, or video'),
	builtin: z.boolean().describe('Whether this nameplate is built into the instance'),
	accent_color: NameplateHexColorSchema.nullable().describe('Optional hex tint color rendered behind the nameplate'),
	fade_mask: z.boolean().describe('Whether a soft directional fade mask is applied over the nameplate'),
	colors: z.array(NameplateHexColorSchema).min(2).max(4).optional().describe('Gradient stops for CSS nameplates'),
	angle: z.number().int().min(0).max(360).optional().describe('Gradient angle in degrees for CSS nameplates'),
	animation: NameplateAnimationSchema.optional().describe('Animation preset for CSS nameplates'),
	asset_url: z.string().max(NAMEPLATE_URL_MAX_LENGTH).nullable().optional().describe('Resolved image or video URL'),
	static_url: z
		.string()
		.max(NAMEPLATE_URL_MAX_LENGTH)
		.nullable()
		.optional()
		.describe('Optional static fallback image URL for video nameplates'),
	animated: z.boolean().optional().describe('Whether the nameplate asset is animated'),
	created_by: SnowflakeStringType.optional().describe('ID of the user who created this custom nameplate, when known'),
	created_at: z.string().optional().describe('ISO8601 creation timestamp for custom nameplates'),
});

export type NameplateDefinitionResponse = z.infer<typeof NameplateDefinitionSchema>;

export const NameplateCatalogResponse = z.object({
	version: z.number().int().min(0).describe('Monotonic catalog revision for custom nameplates'),
	nameplates: z.array(NameplateDefinitionSchema).describe('All available built-in and custom nameplate styles'),
});

export type NameplateCatalogResponse = z.infer<typeof NameplateCatalogResponse>;

export const CreateNameplateRequest = z
	.object({
		name: createStringType(1, NAMEPLATE_NAME_MAX_LENGTH).describe('Display name of the nameplate style'),
		category: createStringType(1, NAMEPLATE_CATEGORY_MAX_LENGTH)
			.default('Custom')
			.describe('Category label used to group nameplates'),
		kind: NameplateKindSchema.describe('Style kind: css, image, or video'),
		accent_color: NameplateHexColorSchema.nullish().describe('Optional hex tint color like #38bdf8'),
		fade_mask: z.boolean().default(true).describe('Whether to fade the nameplate smoothly towards the username'),
		colors: z.array(NameplateHexColorSchema).min(2).max(4).optional().describe('Gradient colors for css kind'),
		angle: z.number().int().min(0).max(360).optional().describe('Gradient angle in degrees for css kind'),
		animation: NameplateAnimationSchema.optional().describe('CSS animation style'),
		image: createBase64ImageType()
			.nullish()
			.describe('Base64 data URI for an uploaded PNG/GIF/WebP/APNG nameplate image'),
		asset_url: NameplateExternalUrlSchema.nullish().describe('External public URL for an image or WebM/MP4 video'),
		static_url: NameplateExternalUrlSchema.nullish().describe('Optional static PNG/WebP fallback URL for videos'),
		animated: z.boolean().optional().describe('Whether an external image asset is animated'),
	})
	.superRefine((data, ctx) => {
		if (data.kind === 'css') {
			if (!data.colors || data.colors.length < 2) {
				ctx.addIssue({
					code: 'custom',
					path: ['colors'],
					message: 'CSS nameplates require between 2 and 4 hex colors',
				});
			}
		} else if (data.kind === 'image') {
			if (!data.image && !data.asset_url) {
				ctx.addIssue({
					code: 'custom',
					path: ['image'],
					message: 'Image nameplates require an uploaded image or an asset_url',
				});
			}
		} else if (data.kind === 'video') {
			if (!data.asset_url) {
				ctx.addIssue({
					code: 'custom',
					path: ['asset_url'],
					message: 'Video nameplates require an asset_url (.webm or .mp4)',
				});
			}
		}
	});

export type CreateNameplateRequest = z.infer<typeof CreateNameplateRequest>;

export const UpdateNameplateRequest = z.object({
	name: createStringType(1, NAMEPLATE_NAME_MAX_LENGTH).optional(),
	category: createStringType(1, NAMEPLATE_CATEGORY_MAX_LENGTH).optional(),
	kind: NameplateKindSchema.optional(),
	accent_color: NameplateHexColorSchema.nullish(),
	fade_mask: z.boolean().optional(),
	colors: z.array(NameplateHexColorSchema).min(2).max(4).optional(),
	angle: z.number().int().min(0).max(360).optional(),
	animation: NameplateAnimationSchema.optional(),
	image: createBase64ImageType().nullish(),
	asset_url: NameplateExternalUrlSchema.nullish(),
	static_url: NameplateExternalUrlSchema.nullish(),
	animated: z.boolean().optional(),
});

export type UpdateNameplateRequest = z.infer<typeof UpdateNameplateRequest>;

export const ImportNameplatesResponse = z.object({
	imported: z.number().int().min(0).describe('Number of new nameplates added from the source catalog'),
	updated: z.number().int().min(0).describe('Number of existing imported nameplates refreshed'),
	total: z.number().int().min(0).describe('Total number of custom nameplates stored after import'),
	catalog: NameplateCatalogResponse.describe('Updated full nameplate catalog'),
});

export type ImportNameplatesResponse = z.infer<typeof ImportNameplatesResponse>;
