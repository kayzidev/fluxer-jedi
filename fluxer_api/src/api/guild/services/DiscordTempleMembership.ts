// SPDX-License-Identifier: AGPL-3.0-or-later

import type {UserID} from '@app/api/BrandedTypes';
import {fetchMany} from '@app/api/database/CassandraQueryExecution';
import type {DiscordClaimGuildRow} from '@app/api/database/types/DiscordClaimTypes';
import {DiscordClaimRepository} from '@app/api/guild/repositories/DiscordClaimRepository';
import type {GuildRepository} from '@app/api/guild/repositories/GuildRepository';
import type {GuildMemberService} from '@app/api/guild/services/GuildMemberService';
import type {RequestCache} from '@app/api/middleware/RequestCacheMiddleware';
import {DiscordClaimGuilds} from '@app/api/Tables';
import {NO_TIER_CONTEXT} from '@app/api/user/AccountTier';

const importedGuilds = DiscordClaimGuilds.selectCql();

export async function joinImportedTempleMember(
	guilds: GuildRepository,
	members: GuildMemberService,
	userId: UserID,
	subject: string,
	ip: string | null,
	requestCache: RequestCache,
): Promise<void> {
	const claims = new DiscordClaimRepository();
	const imports = await fetchMany<DiscordClaimGuildRow>(importedGuilds, {});
	const matches = [];
	for (const entry of imports) {
		if (!entry.enabled) continue;
		const guild = await guilds.findUnique(entry.guild_id);
		if (guild?.name === 'Le Temple Jedi') matches.push(entry.guild_id);
	}
	const [guildId] = matches;
	if (!guildId || matches.length !== 1 || (await guilds.getMember(guildId, userId))) return;
	const claim = await claims.getClaim(guildId, subject);
	if (!claim || (claim.claimed_by_user_id !== null && claim.claimed_by_user_id !== userId)) return;
	await members.addUserToGuild({guildId, userId, ip, requestCache, tierContext: NO_TIER_CONTEXT});
}
