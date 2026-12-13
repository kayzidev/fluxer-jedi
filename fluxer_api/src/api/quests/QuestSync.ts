// SPDX-License-Identifier: AGPL-3.0-or-later

import {createUserID, type UserID} from '@app/api/BrandedTypes';
import type {GatewayActivity} from '@app/api/infrastructure/IGatewayService';
import {parseRoomName} from '@app/api/infrastructure/VoiceRoomContext';
import {Logger} from '@app/api/Logger';
import {sample} from '@app/api/quests/QuestProgress';
import {readProgress, saveProgress} from '@app/api/quests/QuestRepository';
import {mapWithConcurrency} from '@app/api/utils/ConcurrencyUtils';
import type {WorkerDependencies} from '@app/api/worker/WorkerDependencies';

interface Dependencies {
	liveKitService: Pick<WorkerDependencies['liveKitService'], 'listRooms' | 'listServers'>;
	gatewayService: Pick<WorkerDependencies['gatewayService'], 'getVoiceStatesForChannel'>;
	userRepository: {findUnique(id: UserID): Promise<{isBot: boolean} | null>};
}

async function groupedPlayers(players: Set<string>, deps: Dependencies) {
	const grouped = new Set<string>();
	const {liveKitService, gatewayService, userRepository} = deps;
	await mapWithConcurrency(liveKitService.listServers(), 3, async (server) => {
		const result = await liveKitService.listRooms(server);
		if (result.status === 'error') return;
		await mapWithConcurrency(result.rooms, 4, async (room) => {
			const context = parseRoomName(room.name);
			if (!context || room.numParticipants < 2) return;
			const {voiceStates} = await gatewayService.getVoiceStatesForChannel({
				guildId: context.type === 'guild' ? context.guildId : undefined,
				channelId: context.channelId,
			});
			const members = new Set(voiceStates.map((entry) => entry.userId));
			if (members.size < 2 || !Array.from(members).some((id) => players.has(id))) return;
			let humans = 0;
			for (const id of members) {
				const user = await userRepository.findUnique(createUserID(BigInt(id)));
				if (user && !user.isBot) humans++;
				if (humans === 2) break;
			}
			if (humans < 2) return;
			for (const id of members) {
				if (players.has(id)) grouped.add(id);
			}
		});
	});
	return grouped;
}

export async function syncQuests(
	games: ReadonlyMap<UserID, GatewayActivity>,
	deps: Dependencies,
	now = Math.floor(Date.now() / 1000),
) {
	const entries = await mapWithConcurrency(Array.from(games), 8, async ([id, activity]) => {
		const {raw, state} = await readProgress(id);
		if (!state.enabled) return null;
		return {id, raw, state, activity};
	});
	const players = entries.filter((entry) => entry !== null);
	if (!players.length) return;
	const grouped = await groupedPlayers(new Set(players.map(({id}) => id.toString())), deps).catch((error: unknown) => {
		Logger.warn({error}, 'Voice quest sampling unavailable');
		return new Set<string>();
	});
	await mapWithConcurrency(players, 8, async ({id, raw, state, activity}) => {
		const name = activity.name.slice(0, 256);
		const game = {key: activity.url ?? name, name};
		await saveProgress(id, raw, sample(state, game, grouped.has(id.toString()), now));
	});
}
