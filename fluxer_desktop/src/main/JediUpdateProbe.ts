// SPDX-License-Identifier: AGPL-3.0-or-later

import type {DesktopUpdateProbe} from '@electron/main/DesktopUpdateRun';
import {JEDI_LATEST_INFO_URL} from '@electron/main/JediUpdateFeed';
import {moduleNetworkFetch} from '@electron/main/ModuleNetworkFetch';
import {compareShellVersions} from '@electron/main/ModuleVersion';
import {isRecord} from '@fluxer/record_utils/src/RecordGuards';
import {app} from 'electron';

export async function probeJediRelease(): Promise<DesktopUpdateProbe> {
	const response = await moduleNetworkFetch(JEDI_LATEST_INFO_URL, {
		headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'},
		redirect: 'follow',
	});
	if (!response.ok) {
		throw new Error(`Latest release request failed: ${response.status}`);
	}
	const payload: unknown = await response.json();
	if (!isRecord(payload) || typeof payload.version !== 'string' || payload.version.length === 0) {
		throw new Error('Latest release response is missing its version');
	}
	return {
		shellLatestVersion: payload.version,
		shellNewer: compareShellVersions(payload.version, app.getVersion()) > 0,
		modulesChanged: false,
	};
}
