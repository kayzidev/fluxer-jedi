// SPDX-License-Identifier: AGPL-3.0-or-later

import {randomUUID} from 'node:crypto';
import {RichPresenceService} from '@app/api/connection/RichPresenceService';
import {getInstanceConfigRepository} from '@app/api/middleware/ServiceSingletons';
import {syncQuests} from '@app/api/quests/QuestSync';
import {getWorkerDependencies} from '@app/api/worker/WorkerContext';
import type {WorkerTaskHandler} from '@pkgs/worker/src/contracts/WorkerTask';

const LOCK_KEY = 'presence:rich_presence_sync:lock';
const LOCK_TTL_SECONDS = 30;

let sharedService: RichPresenceService | null = null;

function getRichPresenceService(): RichPresenceService {
	if (!sharedService) {
		const {gatewayService} = getWorkerDependencies();
		sharedService = new RichPresenceService(getInstanceConfigRepository(), gatewayService, (games) =>
			syncQuests(games, getWorkerDependencies()),
		);
	}
	return sharedService;
}

const syncRichPresenceTask: WorkerTaskHandler = async (_payload, helpers) => {
	const {kvClient} = getWorkerDependencies();
	const lockToken = randomUUID();
	if (!(await kvClient.acquireLock(LOCK_KEY, lockToken, LOCK_TTL_SECONDS))) {
		helpers.logger.debug('Rich presence sync already running elsewhere');
		return;
	}
	try {
		const summary = await getRichPresenceService().syncOnlineUsers();
		if (summary.updatedUsers > 0) {
			helpers.logger.debug(summary, 'Rich presence sync updated active users');
		}
	} finally {
		await kvClient.releaseLock(LOCK_KEY, lockToken);
	}
};

export default syncRichPresenceTask;
