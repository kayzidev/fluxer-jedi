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
	serverMuted: {
		en: 'You cannot use the soundboard while server muted or deafened',
		fr: 'Tu ne peux pas utiliser le soundboard quand tu es rendu muet ou sourd par le serveur',
	},
	playFailed: {en: 'Could not play this sound', fr: 'Impossible de jouer ce son'},
	fileTooLarge: {en: 'This file is larger than 100 MB', fr: 'Ce fichier dépasse 100 Mo'},
	uploadFailed: {en: 'Could not add this sound', fr: "Impossible d'ajouter ce son"},
	deleteFailed: {en: 'Could not delete this sound', fr: 'Impossible de supprimer ce son'},
	uploaded: {en: 'Sound added', fr: 'Son ajouté'},
	deleted: {en: 'Sound deleted', fr: 'Son supprimé'},
	muteUserSoundboard: {en: "Mute this user's soundboard", fr: 'Couper le soundboard de cet utilisateur'},
	slots: {en: 'Sounds', fr: 'Sons'},
	settingsIntro: {
		en: 'Upload short clips that members can play in voice channels.',
		fr: 'Ajoute de courts extraits que les membres peuvent jouer dans les salons vocaux.',
	},
	chooseFile: {en: 'Choose an audio file', fr: 'Choisir un fichier audio'},
	nameLabel: {en: 'Name', fr: 'Nom'},
	emojiLabel: {en: 'Emoji (optional)', fr: 'Emoji (optionnel)'},
	volumeLabel: {en: 'Volume', fr: 'Volume'},
	upload: {en: 'Upload', fr: 'Envoyer'},
	preview: {en: 'Preview', fr: 'Écouter'},
	saved: {en: 'Saved', fr: 'Enregistré'},
	saveFailed: {en: 'Could not save this sound', fr: "Impossible d'enregistrer ce son"},
	slotsFull: {
		en: 'All sound slots are used. Delete one to add another.',
		fr: 'Tous les emplacements sont utilisés. Supprime un son pour en ajouter un.',
	},
	confirmDelete: {en: 'Delete this sound?', fr: 'Supprimer ce son ?'},
	addedBy: {en: 'Added by', fr: 'Ajouté par'},
	limits: {
		en: 'mp3, ogg, m4a or wav, up to 20 seconds and 100 MB',
		fr: 'mp3, ogg, m4a ou wav, 20 secondes et 100 Mo maximum',
	},
} as const;

export type SoundboardStringKey = keyof typeof STRINGS;

export function soundboardText(key: SoundboardStringKey, locale: string): string {
	return locale.toLowerCase().startsWith('fr') ? STRINGS[key].fr : STRINGS[key].en;
}
