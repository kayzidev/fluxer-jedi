// SPDX-License-Identifier: AGPL-3.0-or-later

import {openFilePicker} from '@app/features/messaging/utils/FilePickerUtils';
import Permission from '@app/features/permissions/state/Permission';
import {Logger} from '@app/features/platform/utils/AppLogger';
import {readBlobAsBase64NoPrefix} from '@app/features/platform/utils/BlobDataUrl';
import {
	createGuildSoundboardSound,
	deleteGuildSoundboardSound,
	listGuildSoundboardSounds,
	playSoundboardSound,
} from '@app/features/soundboard/SoundboardApi';
import {type SoundboardStringKey, soundboardText} from '@app/features/soundboard/SoundboardStrings';
import {MenuGroup} from '@app/features/ui/action_menu/MenuGroup';
import {MenuItem} from '@app/features/ui/action_menu/MenuItem';
import * as ContextMenuCommands from '@app/features/ui/commands/ContextMenuCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import FocusRing from '@app/features/ui/focus_ring/FocusRing';
import {Tooltip} from '@app/features/ui/tooltip/Tooltip';
import Users from '@app/features/user/state/Users';
import styles from '@app/features/voice/components/VoiceControlBar.module.css';
import {getEffectiveAudioState} from '@app/features/voice/engine/VoiceEffectiveAudioState';
import {Permissions} from '@fluxer/constants/src/ChannelConstants';
import {SOUNDBOARD_EXTENSIONS, SOUNDBOARD_MAX_BYTES} from '@fluxer/constants/src/SoundboardConstants';
import type {SoundboardSoundResponse} from '@fluxer/schema/src/domains/guild/SoundboardSchemas';
import {useLingui} from '@lingui/react/macro';
import {MusicNotesIcon} from '@phosphor-icons/react';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback} from 'react';

const logger = new Logger('SoundboardControl');
const ACCEPT = SOUNDBOARD_EXTENSIONS.map((ext) => `.${ext}`).join(',');

function toast(type: 'success' | 'error', text: string): void {
	ToastCommands.createToast({type, children: <span data-flx="soundboard.soundboard-control.toast.span">{text}</span>});
}

function sanitizeName(fileName: string): string {
	const base = fileName
		.replace(/\.[^.]+$/, '')
		.replace(/[^\p{L}\p{N}_ -]/gu, '')
		.trim();
	return base.padEnd(2, '_').slice(0, 32);
}

interface SoundboardMenuProps {
	guildId: string;
	channelId: string;
	locale: string;
	sounds: ReadonlyArray<SoundboardSoundResponse>;
	onClose: () => void;
}

function SoundboardMenu({guildId, channelId, locale, sounds, onClose}: SoundboardMenuProps) {
	const t = (key: SoundboardStringKey) => soundboardText(key, locale);
	const canCreate = Permission.can(Permissions.CREATE_EXPRESSIONS, {guildId});
	const canManage = Permission.can(Permissions.MANAGE_EXPRESSIONS, {guildId});
	const play = (sound: SoundboardSoundResponse) => {
		const audio = getEffectiveAudioState();
		if (audio.serverMute || audio.serverDeaf) {
			toast('error', t('serverMuted'));
			return;
		}
		playSoundboardSound(channelId, sound.id).catch((error) => {
			logger.warn('Failed to play soundboard sound', {error});
			toast('error', t('playFailed'));
		});
	};
	const upload = async () => {
		const [file] = await openFilePicker({accept: ACCEPT});
		if (!file) return;
		if (file.size > SOUNDBOARD_MAX_BYTES) {
			toast('error', t('fileTooLarge'));
			return;
		}
		try {
			await createGuildSoundboardSound(guildId, {
				name: sanitizeName(file.name),
				audioBase64: await readBlobAsBase64NoPrefix(file),
			});
			toast('success', t('uploaded'));
		} catch (error) {
			logger.warn('Failed to upload soundboard sound', {error});
			toast('error', t('uploadFailed'));
		}
	};
	const remove = async (sound: SoundboardSoundResponse) => {
		try {
			await deleteGuildSoundboardSound(guildId, sound.id);
			toast('success', t('deleted'));
		} catch (error) {
			logger.warn('Failed to delete soundboard sound', {error});
			toast('error', t('deleteFailed'));
		}
	};
	return (
		<>
			<MenuGroup data-flx="soundboard.menu.sounds">
				{sounds.length === 0 ? (
					<MenuItem disabled data-flx="soundboard.soundboard-control.soundboard-menu.menu-item">
						{t('empty')}
					</MenuItem>
				) : (
					sounds.map((sound) => (
						<MenuItem
							key={sound.id}
							onClick={() => play(sound)}
							closeOnSelect={false}
							data-flx="soundboard.soundboard-control.soundboard-menu.menu-item.play"
						>
							{sound.emoji ? `${sound.emoji} ${sound.name}` : sound.name}
						</MenuItem>
					))
				)}
			</MenuGroup>
			{canCreate && (
				<MenuGroup data-flx="soundboard.menu.add">
					<MenuItem
						onClick={() => {
							onClose();
							void upload();
						}}
						hint={t('limits')}
						data-flx="soundboard.soundboard-control.soundboard-menu.menu-item.close"
					>
						{t('add')}
					</MenuItem>
				</MenuGroup>
			)}
			{sounds.some((sound) => canManage || (canCreate && sound.creator_id === currentUserId())) && (
				<MenuGroup data-flx="soundboard.menu.remove">
					{sounds
						.filter((sound) => canManage || (canCreate && sound.creator_id === currentUserId()))
						.map((sound) => (
							<MenuItem
								key={sound.id}
								danger
								onClick={() => void remove(sound)}
								data-flx="soundboard.soundboard-control.soundboard-menu.menu-item--2"
							>
								{`${t('remove')} · ${sound.name}`}
							</MenuItem>
						))}
				</MenuGroup>
			)}
		</>
	);
}

function currentUserId(): string | null {
	return Users.currentUserId ?? null;
}

export const SoundboardControl = observer(function SoundboardControl({
	guildId,
	channelId,
}: {
	guildId: string;
	channelId: string;
}) {
	const {i18n} = useLingui();
	const locale = i18n.locale;
	const label = soundboardText('soundboard', locale);
	const open = useCallback(
		async (event: React.MouseEvent<HTMLElement>) => {
			let sounds: ReadonlyArray<SoundboardSoundResponse> = [];
			try {
				sounds = await listGuildSoundboardSounds(guildId);
			} catch (error) {
				logger.warn('Failed to load soundboard', {error});
				toast('error', soundboardText('loadFailed', locale));
				return;
			}
			ContextMenuCommands.openAboveElementBottomLeft(event, ({onClose}) => (
				<SoundboardMenu
					guildId={guildId}
					channelId={channelId}
					locale={locale}
					sounds={sounds}
					onClose={onClose}
					data-flx="soundboard.menu"
				/>
			));
		},
		[guildId, channelId, locale],
	);
	return (
		<div className={styles.buttonContainer} data-flx="soundboard.control">
			<Tooltip text={label} data-flx="soundboard.control.tooltip">
				<FocusRing offset={-2} data-flx="soundboard.control.focus-ring">
					<button
						type="button"
						className={styles.button}
						onClick={(event) => void open(event)}
						aria-label={label}
						aria-haspopup="menu"
						data-flx="soundboard.control.button"
					>
						<MusicNotesIcon weight="bold" className={styles.icon} data-flx="soundboard.control.icon" />
					</button>
				</FocusRing>
			</Tooltip>
		</div>
	);
});
