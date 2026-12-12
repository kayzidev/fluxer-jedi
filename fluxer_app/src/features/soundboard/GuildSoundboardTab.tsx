// SPDX-License-Identifier: AGPL-3.0-or-later

import {ConfirmModal} from '@app/features/app/components/dialogs/ConfirmModal';
import {openFilePicker} from '@app/features/messaging/utils/FilePickerUtils';
import Permission from '@app/features/permissions/state/Permission';
import {Logger} from '@app/features/platform/utils/AppLogger';
import {readBlobAsBase64NoPrefix} from '@app/features/platform/utils/BlobDataUrl';
import styles from '@app/features/soundboard/GuildSoundboardTab.module.css';
import {
	createGuildSoundboardSound,
	deleteGuildSoundboardSound,
	listGuildSoundboardSounds,
	updateGuildSoundboardSound,
} from '@app/features/soundboard/SoundboardApi';
import SoundboardPlaybackEngine from '@app/features/soundboard/SoundboardPlaybackEngine';
import {type SoundboardStringKey, soundboardText} from '@app/features/soundboard/SoundboardStrings';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import Users from '@app/features/user/state/Users';
import {Permissions} from '@fluxer/constants/src/ChannelConstants';
import {
	SOUNDBOARD_EXTENSIONS,
	SOUNDBOARD_MAX_BYTES,
	SOUNDBOARD_MAX_SOUNDS_PER_GUILD,
	SOUNDBOARD_NAME_MAX_LENGTH,
	SOUNDBOARD_VOLUME_DEFAULT_PERCENT,
} from '@fluxer/constants/src/SoundboardConstants';
import type {SoundboardSoundResponse} from '@fluxer/schema/src/domains/guild/SoundboardSchemas';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useCallback, useEffect, useState} from 'react';

const logger = new Logger('GuildSoundboardTab');
const ACCEPT = SOUNDBOARD_EXTENSIONS.map((ext) => `.${ext}`).join(',');

function defaultNameFromFile(fileName: string): string {
	const base = fileName
		.replace(/\.[^.]+$/, '')
		.replace(/[^\p{L}\p{N}_ -]/gu, '')
		.trim();
	return base.padEnd(2, '_').slice(0, SOUNDBOARD_NAME_MAX_LENGTH);
}

const SoundRow = observer(function SoundRow({
	guildId,
	sound,
	locale,
	canEdit,
	onChanged,
	onDeleted,
}: {
	guildId: string;
	sound: SoundboardSoundResponse;
	locale: string;
	canEdit: boolean;
	onChanged: (next: SoundboardSoundResponse) => void;
	onDeleted: (soundId: string) => void;
}) {
	const t = (key: SoundboardStringKey) => soundboardText(key, locale);
	const [name, setName] = useState(sound.name);
	const [emoji, setEmoji] = useState(sound.emoji ?? '');
	const [volume, setVolume] = useState(sound.volume);
	const creator = Users.getUser(sound.creator_id);
	const save = async (patch: {name?: string; emoji?: string | null; volume?: number}) => {
		try {
			onChanged(await updateGuildSoundboardSound(guildId, sound.id, patch));
		} catch (error) {
			logger.warn('Failed to save soundboard sound', {error});
			ToastCommands.createToast({
				type: 'error',
				children: <span data-flx="soundboard.guild-soundboard-tab.save.span">{t('saveFailed')}</span>,
			});
			setName(sound.name);
			setEmoji(sound.emoji ?? '');
			setVolume(sound.volume);
		}
	};
	const confirmDelete = () => {
		ModalCommands.push(
			modal(() => (
				<ConfirmModal
					title={t('confirmDelete')}
					description={sound.name}
					primaryText={t('remove')}
					primaryVariant="danger"
					onPrimary={async () => {
						try {
							await deleteGuildSoundboardSound(guildId, sound.id);
							onDeleted(sound.id);
						} catch (error) {
							logger.warn('Failed to delete soundboard sound', {error});
							ToastCommands.createToast({
								type: 'error',
								children: (
									<span data-flx="soundboard.guild-soundboard-tab.confirm-delete.span">{t('deleteFailed')}</span>
								),
							});
						}
					}}
					data-flx="soundboard.guild-soundboard-tab.confirm-delete.confirm-modal"
				/>
			)),
		);
	};
	return (
		<div className={styles.sound} data-flx="soundboard.guild-soundboard-tab.sound-row.sound">
			<input
				className={`${styles.input} ${styles.emojiInput}`}
				value={emoji}
				maxLength={16}
				disabled={!canEdit}
				aria-label={t('emojiLabel')}
				onChange={(event) => setEmoji(event.target.value)}
				onBlur={() => emoji !== (sound.emoji ?? '') && void save({emoji: emoji.trim() === '' ? null : emoji.trim()})}
				data-flx="soundboard.guild-soundboard-tab.sound-row.input.set-emoji"
			/>
			<div className={styles.soundName} data-flx="soundboard.guild-soundboard-tab.sound-row.sound-name">
				<input
					className={styles.input}
					value={name}
					maxLength={SOUNDBOARD_NAME_MAX_LENGTH}
					disabled={!canEdit}
					aria-label={t('nameLabel')}
					onChange={(event) => setName(event.target.value)}
					onBlur={() => name.trim() !== sound.name && name.trim().length >= 2 && void save({name: name.trim()})}
					data-flx="soundboard.guild-soundboard-tab.sound-row.input.set-name"
				/>
				<div className={styles.meta} data-flx="soundboard.guild-soundboard-tab.sound-row.meta">
					<span data-flx="soundboard.guild-soundboard-tab.sound-row.span">{`${(sound.duration_ms / 1000).toFixed(1)}s${creator ? ` · ${t('addedBy')} ${creator.username}` : ''}`}</span>
				</div>
			</div>
			<input
				className={styles.slider}
				type="range"
				min={0}
				max={100}
				value={volume}
				disabled={!canEdit}
				aria-label={t('volumeLabel')}
				onChange={(event) => setVolume(Number(event.target.value))}
				onPointerUp={() => volume !== sound.volume && void save({volume})}
				onKeyUp={() => volume !== sound.volume && void save({volume})}
				data-flx="soundboard.guild-soundboard-tab.sound-row.slider.set-volume.range"
			/>
			<div className={styles.actions} data-flx="soundboard.guild-soundboard-tab.sound-row.actions">
				<Button
					small
					variant="secondary"
					onClick={() =>
						void SoundboardPlaybackEngine.play({hash: sound.hash, url: sound.url, volumePercent: volume, force: true})
					}
					data-flx="soundboard.guild-soundboard-tab.sound-row.button"
				>
					{t('preview')}
				</Button>
				{canEdit && (
					<Button
						small
						variant="danger"
						onClick={confirmDelete}
						data-flx="soundboard.guild-soundboard-tab.sound-row.button.confirm-delete"
					>
						{t('remove')}
					</Button>
				)}
			</div>
		</div>
	);
});

const GuildSoundboardTab = observer(function GuildSoundboardTab({guildId}: {guildId: string}) {
	const {i18n} = useLingui();
	const locale = i18n.locale;
	const t = (key: SoundboardStringKey) => soundboardText(key, locale);
	const canCreate = Permission.can(Permissions.CREATE_EXPRESSIONS, {guildId});
	const canManage = Permission.can(Permissions.MANAGE_EXPRESSIONS, {guildId});
	const [sounds, setSounds] = useState<ReadonlyArray<SoundboardSoundResponse>>([]);
	const [loading, setLoading] = useState(true);
	const [file, setFile] = useState<File | null>(null);
	const [name, setName] = useState('');
	const [emoji, setEmoji] = useState('');
	const [volume, setVolume] = useState(SOUNDBOARD_VOLUME_DEFAULT_PERCENT);
	const [uploading, setUploading] = useState(false);
	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		listGuildSoundboardSounds(guildId)
			.then((list) => !cancelled && setSounds(list))
			.catch((error) => {
				logger.warn('Failed to load soundboard', {error});
				ToastCommands.createToast({
					type: 'error',
					children: <span data-flx="soundboard.guild-soundboard-tab.span">{t('loadFailed')}</span>,
				});
			})
			.finally(() => !cancelled && setLoading(false));
		return () => {
			cancelled = true;
		};
	}, [guildId]);
	const full = sounds.length >= SOUNDBOARD_MAX_SOUNDS_PER_GUILD;
	const pickFile = useCallback(async () => {
		const [picked] = await openFilePicker({accept: ACCEPT});
		if (!picked) return;
		if (picked.size > SOUNDBOARD_MAX_BYTES) {
			ToastCommands.createToast({
				type: 'error',
				children: <span data-flx="soundboard.guild-soundboard-tab.pick-file.too-large">{t('fileTooLarge')}</span>,
			});
			return;
		}
		setFile(picked);
		setName((current) => current || defaultNameFromFile(picked.name));
	}, []);
	const upload = async () => {
		if (!file) return;
		setUploading(true);
		try {
			const created = await createGuildSoundboardSound(guildId, {
				name: name.trim(),
				emoji: emoji.trim() === '' ? null : emoji.trim(),
				volume,
				audioBase64: await readBlobAsBase64NoPrefix(file),
			});
			setSounds((current) => [...current, created]);
			setFile(null);
			setName('');
			setEmoji('');
			setVolume(SOUNDBOARD_VOLUME_DEFAULT_PERCENT);
			ToastCommands.createToast({
				type: 'success',
				children: <span data-flx="soundboard.guild-soundboard-tab.upload.span">{t('uploaded')}</span>,
			});
		} catch (error) {
			logger.warn('Failed to upload soundboard sound', {error});
			ToastCommands.createToast({
				type: 'error',
				children: <span data-flx="soundboard.guild-soundboard-tab.upload.span--2">{t('uploadFailed')}</span>,
			});
		} finally {
			setUploading(false);
		}
	};
	const currentUserId = Users.currentUserId;
	return (
		<div className={styles.root} data-flx="soundboard.guild-soundboard-tab.root">
			<div className={styles.intro} data-flx="soundboard.guild-soundboard-tab.intro">
				{t('settingsIntro')}
			</div>
			<div className={styles.counter} data-flx="soundboard.guild-soundboard-tab.counter">
				{t('slots')}: {sounds.length}/{SOUNDBOARD_MAX_SOUNDS_PER_GUILD}
			</div>
			{canCreate && (
				<div className={styles.card} data-flx="soundboard.guild-soundboard-tab.card">
					<div className={styles.meta} data-flx="soundboard.guild-soundboard-tab.meta">
						{t('limits')}
					</div>
					{full ? (
						<div className={styles.meta} data-flx="soundboard.guild-soundboard-tab.meta--2">
							{t('slotsFull')}
						</div>
					) : (
						<>
							<div className={styles.row} data-flx="soundboard.guild-soundboard-tab.row">
								<Button
									small
									variant="secondary"
									onClick={() => void pickFile()}
									data-flx="soundboard.guild-soundboard-tab.button"
								>
									{file ? file.name : t('chooseFile')}
								</Button>
							</div>
							<div className={styles.row} data-flx="soundboard.guild-soundboard-tab.row--2">
								<label className={styles.field} data-flx="soundboard.guild-soundboard-tab.field">
									<span className={styles.label} data-flx="soundboard.guild-soundboard-tab.label">
										{t('nameLabel')}
									</span>
									<input
										className={styles.input}
										value={name}
										maxLength={SOUNDBOARD_NAME_MAX_LENGTH}
										onChange={(event) => setName(event.target.value)}
										data-flx="soundboard.guild-soundboard-tab.input.set-name"
									/>
								</label>
								<label className={styles.field} data-flx="soundboard.guild-soundboard-tab.field--2">
									<span className={styles.label} data-flx="soundboard.guild-soundboard-tab.label--2">
										{t('emojiLabel')}
									</span>
									<input
										className={`${styles.input} ${styles.emojiInput}`}
										value={emoji}
										maxLength={16}
										onChange={(event) => setEmoji(event.target.value)}
										data-flx="soundboard.guild-soundboard-tab.input.set-emoji"
									/>
								</label>
								<label className={styles.field} data-flx="soundboard.guild-soundboard-tab.field--3">
									<span className={styles.label} data-flx="soundboard.guild-soundboard-tab.label--3">
										{t('volumeLabel')} ({volume}%)
									</span>
									<input
										type="range"
										min={0}
										max={100}
										value={volume}
										onChange={(event) => setVolume(Number(event.target.value))}
										data-flx="soundboard.guild-soundboard-tab.input.set-volume.range"
									/>
								</label>
							</div>
							<div className={styles.row} data-flx="soundboard.guild-soundboard-tab.row--3">
								<Button
									small
									submitting={uploading}
									disabled={!file || name.trim().length < 2}
									onClick={() => void upload()}
									data-flx="soundboard.guild-soundboard-tab.button--2"
								>
									{t('upload')}
								</Button>
							</div>
						</>
					)}
				</div>
			)}
			{!loading && sounds.length === 0 && (
				<div className={styles.empty} data-flx="soundboard.guild-soundboard-tab.empty">
					{t('empty')}
				</div>
			)}
			{sounds.map((sound) => (
				<SoundRow
					key={sound.id}
					guildId={guildId}
					sound={sound}
					locale={locale}
					canEdit={canManage || (canCreate && sound.creator_id === currentUserId)}
					onChanged={(next) => setSounds((current) => current.map((s) => (s.id === next.id ? next : s)))}
					onDeleted={(soundId) => setSounds((current) => current.filter((s) => s.id !== soundId))}
					data-flx="soundboard.guild-soundboard-tab.sound-row"
				/>
			))}
		</div>
	);
});

export default GuildSoundboardTab;
