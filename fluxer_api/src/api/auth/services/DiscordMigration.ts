// SPDX-License-Identifier: AGPL-3.0-or-later

import type {ApiContext} from '@app/api/ApiContext';
import {
	DISCORD_ISSUER,
	DISCORD_MIGRATION_DISABLED,
	DISCORD_MIGRATION_DONE,
	discordProfileIdentifier,
} from '@app/api/auth/services/DiscordSso';
import {ssoIdentityTrait, ssoIdentityTraits} from '@app/api/auth/services/SsoIdentityLinks';
import type {SsoIdentityRepository} from '@app/api/auth/services/SsoIdentityRepository';
import {ConnectionRepository} from '@app/api/connection/ConnectionRepository';
import type {UserSsoIdentityRow} from '@app/api/database/types/AuthTypes';
import {canJoinSingleCommunity} from '@app/api/instance/SingleCommunityService';
import type {User} from '@app/api/models/User';
import {isAccountLimited} from '@app/api/user/AccountLimit';
import {getLocalCredential} from '@app/api/user/AccountTier';
import {isSignInRefused, isSsoLinkedUser} from '@app/api/user/UserHelpers';
import {dispatchUserUpdate} from '@app/api/user/UserMappers';
import {LocalCredentialKinds} from '@fluxer/constants/src/AccountTierConstants';
import {ValidationErrorCodes} from '@fluxer/constants/src/ValidationErrorCodes';
import {InputValidationError} from '@fluxer/errors/src/domains/core/InputValidationError';
import {snowflakeToDate} from '@fluxer/snowflake/src/Snowflake';

interface DiscordMigration {
	user: User;
	duplicate: {account: User; identity: UserSsoIdentityRow} | null;
}

function conflict(): never {
	throw InputValidationError.fromCode('sub', ValidationErrorCodes.DISCORD_PROFILE_REQUIRES_SIGN_IN);
}

function eligible(user: User): boolean {
	return canJoinSingleCommunity(user) && !isSignInRefused(user) && !isAccountLimited(user);
}

// Legacy auto-provisioning allocated the snowflake immediately before claiming the subject.
// Never displace an explicit link, a privileged account or a holder with local credentials.
function possibleDuplicate(user: User, sub: string): boolean {
	return (
		eligible(user) &&
		user.acls.size === 0 &&
		user.flags === 0n &&
		!user.hasEverPurchased &&
		getLocalCredential(user) === LocalCredentialKinds.NONE &&
		!user.passwordLastChangedAt &&
		user.authenticatorTypes.size === 0 &&
		!user.totpSecret &&
		user.traits.has(ssoIdentityTrait(DISCORD_ISSUER, sub)) &&
		!user.traits.has(DISCORD_MIGRATION_DONE)
	);
}

export async function resolveDiscordMigration(
	ctx: ApiContext,
	identities: SsoIdentityRepository,
	sub: string,
	mapped: User | null,
): Promise<DiscordMigration | null> {
	if (mapped && !possibleDuplicate(mapped, sub)) return null;
	const owners = await new ConnectionRepository().verifiedOAuthOwners(discordProfileIdentifier(sub));
	if (owners.size > 1) {
		if (mapped) return null;
		conflict();
	}
	const [owner] = owners.keys();
	if (!owner || owner === mapped?.id) return null;
	let duplicate: DiscordMigration['duplicate'] = null;
	if (mapped) {
		const identity = await identities.findIdentity(DISCORD_ISSUER, sub);
		const verified = owners.get(owner);
		const created = snowflakeToDate(mapped.id).getTime();
		if (!identity || identity.user_id !== mapped.id) conflict();
		if (
			!verified ||
			verified.getTime() >= created ||
			owner >= mapped.id ||
			Math.abs(identity.claimed_at.getTime() - created) > 60_000
		)
			return null;
		const links = await identities.listForUser(mapped.id);
		if (links.length !== 1 || links[0]?.subject !== sub || links[0].provider_id !== DISCORD_ISSUER) return null;
		duplicate = {account: mapped, identity};
	}
	const user = await ctx.services.users.findUnique(owner);
	if (
		!user ||
		!eligible(user) ||
		user.traits.has(DISCORD_MIGRATION_DISABLED) ||
		isSsoLinkedUser(user) ||
		(await identities.listForUser(owner)).length > 0
	)
		conflict();
	return {user, duplicate};
}

export async function transferDiscordLogin(
	ctx: ApiContext,
	identities: SsoIdentityRepository,
	migration: DiscordMigration,
): Promise<void> {
	if (!migration.duplicate) return;
	const {account, identity} = migration.duplicate;
	if (!(await identities.transferIdentity(identity, migration.user.id))) conflict();
	const traits = new Set(account.traits);
	for (const trait of ssoIdentityTraits(DISCORD_ISSUER, identity.subject)) traits.delete(trait);
	const updated = await ctx.services.users.patchUpsert(account.id, {traits}, account.toRow());
	await dispatchUserUpdate(ctx.services.gateway, updated);
}
