// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Fork-local strings for the soundboard. Kept out of the Lingui catalogs on purpose so that upstream
 * i18n extraction never conflicts with them. French is used when the UI locale starts with "fr".
 */
const STRINGS = {
	soundboard: {en: 'Soundboard', fr: 'Soundboard'},
	empty: {en: 'No sounds yet', fr: 'Aucun son pour le moment'},
	add: {en: 'Add a sound…', fr: 'Ajouter un son…'},
	remove: {en: 'Delete', fr: 'Supprimer'},
	loadFailed: {en: 'Could not load the soundboard', fr: 'Impossible de charger le soundboard'},
	playFailed: {en: 'Could not play this sound', fr: 'Impossible de jouer ce son'},
	uploadFailed: {en: 'Could not add this sound', fr: "Impossible d'ajouter ce son"},
	deleteFailed: {en: 'Could not delete this sound', fr: 'Impossible de supprimer ce son'},
	uploaded: {en: 'Sound added', fr: 'Son ajouté'},
	deleted: {en: 'Sound deleted', fr: 'Son supprimé'},
	limits: {
		en: 'mp3, ogg, m4a or wav, up to 5 seconds and 512 KB',
		fr: 'mp3, ogg, m4a ou wav, 5 secondes et 512 Ko maximum',
	},
} as const;

export type SoundboardStringKey = keyof typeof STRINGS;

export function soundboardText(key: SoundboardStringKey, locale: string): string {
	return locale.toLowerCase().startsWith('fr') ? STRINGS[key].fr : STRINGS[key].en;
}
