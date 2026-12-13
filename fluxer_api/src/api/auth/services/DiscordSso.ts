// SPDX-License-Identifier: AGPL-3.0-or-later

import {connectionProviderFingerprint} from '@app/api/connection/ConnectionProviders';
import {ValidationErrorCodes} from '@fluxer/constants/src/ValidationErrorCodes';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';
import {EmailType} from '@fluxer/schema/src/primitives/UserValidators';
import {z} from 'zod';

export const DISCORD_ISSUER = 'https://discord.com';
export const DISCORD_MIGRATION_DONE = 'sso:discord_migration_done';
export const DISCORD_MIGRATION_DISABLED = 'discord_sso_migration_disabled';
export const discordOAuth = {
	authorizationUrl: `${DISCORD_ISSUER}/oauth2/authorize`,
	tokenUrl: `${DISCORD_ISSUER}/api/oauth2/token`,
	userInfoUrl: `${DISCORD_ISSUER}/api/users/@me`,
	scope: 'identify email',
};

const discordFingerprint = connectionProviderFingerprint({
	kind: 'oauth2',
	issuer: null,
	userinfo_url: discordOAuth.userInfoUrl,
});

export function discordProfileIdentifier(subject: string): string {
	return `discord:${discordFingerprint}:${subject}`;
}

const DiscordUser = z.object({
	id: z.string().regex(/^[1-9]\d{14,19}$/),
	username: z.string().trim().min(1).max(64),
	global_name: z.string().trim().max(128).nullish(),
	email: z.string().nullish(),
	verified: z.boolean().optional(),
	bot: z.literal(false).optional(),
	system: z.literal(false).optional(),
});

export function discordClaims(profile: unknown) {
	const result = DiscordUser.safeParse(profile);
	if (!result.success) throw InputValidationError.fromCode('sub', ValidationErrorCodes.INVALID_SSO_TOKEN);
	const user = result.data;
	if (!user.email) throw InputValidationError.fromCode('email', ValidationErrorCodes.SSO_PROVIDER_DID_NOT_RETURN_EMAIL);
	if (!user.verified)
		throw InputValidationError.fromCode('email_verified', ValidationErrorCodes.SSO_EMAIL_NOT_VERIFIED);
	const email = user.email.trim().toLowerCase();
	if (!EmailType.safeParse(email).success)
		throw InputValidationError.fromCode('email', ValidationErrorCodes.INVALID_EMAIL_ADDRESS);
	return {
		sub: user.id,
		email,
		emailVerified: true,
		preferredUsername: user.username,
		name: user.global_name || user.username,
		groups: null,
		groupsOverage: false,
	};
}
