// SPDX-License-Identifier: AGPL-3.0-or-later

import {useSyncExternalStore} from 'react';

export interface MicTestLevels {
	/** Monitor meter level, 0..1, measured after input volume. */
	readonly meter: number;
	/** RMS seen by the voice activity gate (before input volume), or null until the gate reports. */
	readonly gateRms: number | null;
}

const SILENT_LEVELS: MicTestLevels = {meter: 0, gateRms: null};

export class MicTestLevelStore {
	private snapshot: MicTestLevels = SILENT_LEVELS;
	private readonly listeners = new Set<() => void>();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	readonly getSnapshot = (): MicTestLevels => this.snapshot;

	update(next: Partial<MicTestLevels>): void {
		const merged = {...this.snapshot, ...next};
		if (merged.meter === this.snapshot.meter && merged.gateRms === this.snapshot.gateRms) return;
		this.snapshot = merged;
		for (const listener of this.listeners) listener();
	}

	reset(): void {
		this.update(SILENT_LEVELS);
	}
}

export function useMicTestLevels(store: MicTestLevelStore): MicTestLevels {
	return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
