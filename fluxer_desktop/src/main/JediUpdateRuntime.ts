// SPDX-License-Identifier: AGPL-3.0-or-later

import {createChildLogger} from '@electron/common/Logger';
import {armDesktopUpdate, checkDesktopUpdateNow} from '@electron/main/DesktopUpdateGate';
import {armDesktopUpdatePoll} from '@electron/main/DesktopUpdatePoll';
import {DesktopUpdateRun} from '@electron/main/DesktopUpdateRun';
import {probeJediRelease} from '@electron/main/JediUpdateProbe';
import {resolveShellUpdatePlan} from '@electron/main/ShellUpdateCapability';
import {DOWNLOAD_PAGE_URL} from '@electron/main/UpdaterDownloads';
import {app, shell} from 'electron';

const logger = createChildLogger('JediUpdateRuntime');

const JEDI_UPDATE_POLL_INTERVAL_MS = 30 * 60 * 1000;
const JEDI_UPDATE_POLL_JITTER_RATIO = 0.15;

// Builds du fork : l'UI est embarquée (pas de module system), seule la coque (Velopack / AppImage) se met à jour,
// depuis les GitHub Releases du dépôt. On réutilise la machinerie existante (DesktopUpdateRun + gate + poll).
export function startJediDesktopUpdates(): void {
	if (!app.isPackaged) {
		return;
	}
	const run = new DesktopUpdateRun({
		probe: probeJediRelease,
		stageModules: async () => false,
		activateStagedModules: async () => null,
		shellUpdatePlan: resolveShellUpdatePlan(),
		takeover: {reloadInPlace: async () => {}},
		openDownloadsPage: async () => {
			await shell.openExternal(DOWNLOAD_PAGE_URL);
		},
		reportFailure: (failure) => {
			void import('@electron/main/DesktopUpdatePrompt')
				.then(({reportDesktopUpdateFailure}) => reportDesktopUpdateFailure(failure))
				.catch((error: unknown) => {
					logger.error('Failed to report the desktop update failure', error);
				});
		},
		logger,
	});
	run.markLaunchSettled();
	armDesktopUpdate({
		check: (manual) => run.check({manual}),
		start: () => run.start(),
	});
	armDesktopUpdatePoll({
		plan: {intervalMs: JEDI_UPDATE_POLL_INTERVAL_MS, jitterRatio: JEDI_UPDATE_POLL_JITTER_RATIO},
		check: () => checkDesktopUpdateNow(),
		logger,
	});
}
