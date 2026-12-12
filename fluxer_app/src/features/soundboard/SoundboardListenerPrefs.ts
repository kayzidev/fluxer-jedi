// SPDX-License-Identifier: AGPL-3.0-or-later

import {makePersistent} from '@app/features/platform/utils/MobXPersistence';
import {initializeStore} from '@app/features/platform/utils/StoreInitialization';
import {makeAutoObservable} from 'mobx';

/** Local-only preferences: which users' soundboard sounds this client never plays. */
class SoundboardListenerPrefs {
	localMutes: Record<string, boolean> = {};

	constructor() {
		makeAutoObservable(this, {isMuted: false}, {autoBind: true});
		initializeStore(this, () => makePersistent(this, 'SoundboardListenerPrefs', ['localMutes']));
	}

	isMuted(userId: string): boolean {
		return this.localMutes[userId] ?? false;
	}

	setMuted(userId: string, muted: boolean): void {
		const next = {...this.localMutes};
		if (muted) {
			next[userId] = true;
		} else {
			delete next[userId];
		}
		this.localMutes = next;
	}
}

export default new SoundboardListenerPrefs();
