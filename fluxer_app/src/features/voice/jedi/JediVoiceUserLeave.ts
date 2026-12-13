// SPDX-License-Identifier: AGPL-3.0-or-later

// Fluxer Jedi: remembers when the user left voice on purpose, so the
// post-deploy auto-rejoin never pulls someone back into a call they quit.
let userLeftAt: number | null = null;

export function markVoiceLeftByUser(): void {
	userLeftAt = Date.now();
}

export function getVoiceLeftByUserAt(): number | null {
	return userLeftAt;
}
