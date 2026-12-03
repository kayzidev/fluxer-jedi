// SPDX-License-Identifier: AGPL-3.0-or-later

import {Endpoints} from '@app/features/app/constants/Endpoints';
import {http} from '@app/features/platform/transport/RestTransport';
import {Logger} from '@app/features/platform/utils/AppLogger';
import type {
	DiscordClaimExecuteRequest,
	DiscordClaimExecuteResponse,
	DiscordClaimStatusResponse,
} from '@fluxer/schema/src/domains/guild/DiscordClaimSchemas';
import {makeAutoObservable, runInAction} from 'mobx';

const logger = new Logger('DiscordClaimState');

function makeKey(userId: string, guildId: string): string {
	return `${userId}:${guildId}`;
}

class DiscordClaimState {
	statuses: Map<string, DiscordClaimStatusResponse> = new Map();
	dismissedKeys: Set<string> = new Set();
	private inFlight: Map<string, Promise<DiscordClaimStatusResponse | null>> = new Map();

	constructor() {
		makeAutoObservable<DiscordClaimState, 'inFlight'>(
			this,
			{
				inFlight: false,
			},
			{autoBind: true},
		);
	}

	getStatus(userId: string | null | undefined, guildId: string | null | undefined): DiscordClaimStatusResponse | null {
		if (!userId || !guildId) return null;
		return this.statuses.get(makeKey(userId, guildId)) ?? null;
	}

	isDismissed(userId: string | null | undefined, guildId: string | null | undefined): boolean {
		if (!userId || !guildId) return false;
		return this.dismissedKeys.has(makeKey(userId, guildId));
	}

	dismiss(userId: string, guildId: string): void {
		this.dismissedKeys.add(makeKey(userId, guildId));
	}

	shouldShowNagbar(userId: string | null | undefined, guildId: string | null | undefined): boolean {
		if (!userId || !guildId) return false;
		if (this.isDismissed(userId, guildId)) return false;
		const status = this.getStatus(userId, guildId);
		if (!status?.enabled) return false;
		if (!status.discord_connected) {
			return status.discord_provider_available;
		}
		if (!status.claim) return false;
		return !status.claim.already_claimed_by_me && !status.claim.claimed_by_other;
	}

	async fetchStatus(userId: string, guildId: string, force = false): Promise<DiscordClaimStatusResponse | null> {
		const key = makeKey(userId, guildId);
		if (!force && this.statuses.has(key)) {
			return this.statuses.get(key) ?? null;
		}
		const existing = this.inFlight.get(key);
		if (existing && !force) {
			return existing;
		}
		const promise = (async () => {
			try {
				const response = await http.get<DiscordClaimStatusResponse>(Endpoints.GUILD_DISCORD_CLAIM(guildId));
				runInAction(() => {
					this.statuses.set(key, response.body);
				});
				return response.body;
			} catch (error) {
				logger.debug(`Failed to fetch Discord claim status for guild ${guildId}:`, error);
				return null;
			} finally {
				this.inFlight.delete(key);
			}
		})();
		this.inFlight.set(key, promise);
		return promise;
	}

	async executeClaim(
		userId: string,
		guildId: string,
		payload: DiscordClaimExecuteRequest,
	): Promise<DiscordClaimExecuteResponse> {
		const response = await http.post<DiscordClaimExecuteResponse>(Endpoints.GUILD_DISCORD_CLAIM(guildId), {
			body: payload,
		});
		const key = makeKey(userId, guildId);
		runInAction(() => {
			const current = this.statuses.get(key);
			if (current?.claim) {
				this.statuses.set(key, {
					...current,
					claim: {
						...current.claim,
						already_claimed_by_me: true,
					},
				});
			}
		});
		return response.body;
	}
}

export default new DiscordClaimState();
