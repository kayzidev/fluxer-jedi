// SPDX-License-Identifier: AGPL-3.0-or-later

// Fork Fluxer Jedi : les mises à jour du client desktop viennent des GitHub Releases du dépôt
// (jamais d'un autre hôte). Chaque release contient :
//   - Windows (Velopack) : releases.win.json + app.fluxer-<version>-full.nupkg (lus par velopack lui-même)
//   - Linux : Fluxer-Jedi-linux-x64.AppImage
//   - latest.json : {version, pub_date, files: {setup|appimage|rpm|tar_gz|zip: {url, sha256}}}
// `releases/latest/download/<asset>` redirige vers l'asset de la dernière release publiée.

const JEDI_REPOSITORY = 'kayzidev/fluxer-jedi';

export const JEDI_RELEASES_PAGE_URL = `https://github.com/${JEDI_REPOSITORY}/releases/latest`;
export const JEDI_FEED_BASE_URL = `https://github.com/${JEDI_REPOSITORY}/releases/latest/download`;
export const JEDI_LATEST_INFO_URL = `${JEDI_FEED_BASE_URL}/latest.json`;
export const JEDI_APPIMAGE_URL = `${JEDI_FEED_BASE_URL}/Fluxer-Jedi-linux-x64.AppImage`;

// Les builds du fork ne contactent que ce dépôt : un lien de téléchargement venu du feed doit rester sur github.com.
export function isJediReleaseDownloadUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			url.protocol === 'https:' && url.hostname === 'github.com' && url.pathname.startsWith(`/${JEDI_REPOSITORY}/`)
		);
	} catch {
		return false;
	}
}
