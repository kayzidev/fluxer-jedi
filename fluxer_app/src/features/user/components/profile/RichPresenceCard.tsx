// SPDX-License-Identifier: AGPL-3.0-or-later

import {OPEN_LINK_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import {openExternalUrlWithWarning} from '@app/features/messaging/utils/ExternalLinkUtils';
import type {PresenceActivity} from '@app/features/presence/types/PresenceActivity';
import {Button} from '@app/features/ui/button/Button';
import {LiveBadge} from '@app/features/ui/components/LiveBadge';
import {Tooltip} from '@app/features/ui/tooltip/Tooltip';
import styles from '@app/features/user/components/profile/RichPresenceCard.module.css';
import {getFormattingLocale} from '@app/features/user/utils/LocaleUtils';
import {ActivityTypes} from '@fluxer/constants/src/StatusConstants';
import type {I18n} from '@lingui/core';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {
	ArrowSquareOutIcon,
	BroadcastIcon,
	EyeIcon,
	GameControllerIcon,
	HeadphonesIcon,
	MusicNotesIcon,
	SpotifyLogoIcon,
	SteamLogoIcon,
	TwitchLogoIcon,
} from '@phosphor-icons/react';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useEffect, useState} from 'react';

const LISTENING_TO_SPOTIFY_DESCRIPTOR = msg({
	message: 'Listening to Spotify',
	comment: 'Header on a user profile Rich Presence card for Spotify playback.',
});
const LISTENING_TO_PROVIDER_DESCRIPTOR = msg({
	message: 'Listening to {name}',
	comment: 'Header on a user profile Rich Presence card for a generic music service.',
});
const STREAMING_ON_TWITCH_DESCRIPTOR = msg({
	message: 'Streaming on Twitch',
	comment: 'Header on a user profile Rich Presence card for a Twitch livestream.',
});
const STREAMING_PROVIDER_DESCRIPTOR = msg({
	message: 'Streaming on {name}',
	comment: 'Header on a user profile Rich Presence card for a generic livestream.',
});
const PLAYING_A_GAME_DESCRIPTOR = msg({
	message: 'Playing a game',
	comment: 'Header on a user profile Rich Presence card for a game activity.',
});
const WATCHING_DESCRIPTOR = msg({
	message: 'Watching {name}',
	comment: 'Header on a user profile Rich Presence card for a watching activity.',
});
const ELAPSED_TIME_DESCRIPTOR = msg({
	message: '{duration} elapsed',
	comment: 'Elapsed session timer on a user profile Rich Presence card. Preserve {duration}.',
});
const LISTEN_ON_SPOTIFY_DESCRIPTOR = msg({
	message: 'Listen on Spotify',
	comment: 'Action button label on a Spotify Rich Presence card.',
});
const WATCH_ON_TWITCH_DESCRIPTOR = msg({
	message: 'Watch on Twitch',
	comment: 'Action button label on a Twitch Rich Presence card.',
});
const VIEW_ON_STEAM_DESCRIPTOR = msg({
	message: 'View on Steam',
	comment: 'Action button label on a Steam Rich Presence card.',
});
const VIEWERS_ARIA_DESCRIPTOR = msg({
	message: '{count} viewers',
	comment: 'Accessible label for Twitch viewer count on a Rich Presence card.',
});

function formatDurationMs(durationMs: number): string {
	const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const paddedSeconds = String(seconds).padStart(2, '0');
	if (hours > 0) {
		const paddedMinutes = String(minutes).padStart(2, '0');
		return `${hours}:${paddedMinutes}:${paddedSeconds}`;
	}
	return `${minutes}:${paddedSeconds}`;
}

function getHeaderLabel(i18n: I18n, activity: PresenceActivity): string {
	if (activity.type === ActivityTypes.LISTENING) {
		if (activity.providerId === 'spotify') {
			return i18n._(LISTENING_TO_SPOTIFY_DESCRIPTOR);
		}
		return i18n._(LISTENING_TO_PROVIDER_DESCRIPTOR, {name: activity.name});
	}
	if (activity.type === ActivityTypes.STREAMING) {
		if (activity.providerId === 'twitch') {
			return i18n._(STREAMING_ON_TWITCH_DESCRIPTOR);
		}
		return i18n._(STREAMING_PROVIDER_DESCRIPTOR, {name: activity.name});
	}
	if (activity.type === ActivityTypes.WATCHING) {
		return i18n._(WATCHING_DESCRIPTOR, {name: activity.name});
	}
	return i18n._(PLAYING_A_GAME_DESCRIPTOR);
}

function getActionButtonLabel(i18n: I18n, activity: PresenceActivity): string {
	if (activity.providerId === 'spotify') {
		return i18n._(LISTEN_ON_SPOTIFY_DESCRIPTOR);
	}
	if (activity.providerId === 'twitch') {
		return i18n._(WATCH_ON_TWITCH_DESCRIPTOR);
	}
	if (activity.providerId === 'steam') {
		return i18n._(VIEW_ON_STEAM_DESCRIPTOR);
	}
	return i18n._(OPEN_LINK_DESCRIPTOR);
}

function renderHeaderIcon(activity: PresenceActivity): React.ReactNode {
	if (activity.providerId === 'spotify') {
		return (
			<SpotifyLogoIcon
				weight="fill"
				className={clsx(styles.headerIcon, styles.headerIconSpotify)}
				aria-hidden="true"
				data-flx="user.profile.rich-presence-card.spotify-header-icon"
			/>
		);
	}
	if (activity.providerId === 'twitch') {
		return (
			<TwitchLogoIcon
				weight="fill"
				className={clsx(styles.headerIcon, styles.headerIconTwitch)}
				aria-hidden="true"
				data-flx="user.profile.rich-presence-card.twitch-header-icon"
			/>
		);
	}
	if (activity.providerId === 'steam') {
		return (
			<SteamLogoIcon
				weight="fill"
				className={clsx(styles.headerIcon, styles.headerIconSteam)}
				aria-hidden="true"
				data-flx="user.profile.rich-presence-card.steam-header-icon"
			/>
		);
	}
	if (activity.type === ActivityTypes.LISTENING) {
		return (
			<HeadphonesIcon
				weight="fill"
				className={clsx(styles.headerIcon, styles.headerIconSpotify)}
				aria-hidden="true"
				data-flx="user.profile.rich-presence-card.headphones-header-icon"
			/>
		);
	}
	if (activity.type === ActivityTypes.STREAMING) {
		return (
			<BroadcastIcon
				weight="fill"
				className={clsx(styles.headerIcon, styles.headerIconTwitch)}
				aria-hidden="true"
				data-flx="user.profile.rich-presence-card.broadcast-header-icon"
			/>
		);
	}
	return (
		<GameControllerIcon
			weight="fill"
			className={clsx(styles.headerIcon, styles.headerIconSteam)}
			aria-hidden="true"
			data-flx="user.profile.rich-presence-card.gamepad-header-icon"
		/>
	);
}

const ActivityArtworkFallback: React.FC<{isListening: boolean}> = ({isListening}) => {
	if (isListening) {
		return (
			<MusicNotesIcon
				weight="fill"
				className={styles.artworkFallbackIcon}
				aria-hidden="true"
				data-flx="user.profile.rich-presence-card.artwork-music-icon"
			/>
		);
	}
	return (
		<GameControllerIcon
			weight="fill"
			className={styles.artworkFallbackIcon}
			aria-hidden="true"
			data-flx="user.profile.rich-presence-card.artwork-game-icon"
		/>
	);
};

interface RichPresenceCardProps {
	activity: PresenceActivity;
}

export const RichPresenceCard: React.FC<RichPresenceCardProps> = observer(({activity}) => {
	const {i18n} = useLingui();
	const [imageFailed, setImageFailed] = useState(false);
	const [now, setNow] = useState(() => Date.now());
	const hasTimers = activity.startedAt != null;

	useEffect(() => {
		setImageFailed(false);
	}, [activity.imageUrl]);

	useEffect(() => {
		if (!hasTimers) {
			return;
		}
		setNow(Date.now());
		const intervalId = window.setInterval(() => {
			setNow(Date.now());
		}, 1000);
		return () => window.clearInterval(intervalId);
	}, [hasTimers, activity.startedAt, activity.endsAt]);

	const handleOpenExternal = useCallback(() => {
		if (activity.url) {
			openExternalUrlWithWarning(activity.url);
		}
	}, [activity.url]);

	const handleImageError = useCallback(() => {
		setImageFailed(true);
	}, []);

	const headerLabel = getHeaderLabel(i18n, activity);
	const showArtwork = Boolean(activity.imageUrl && !imageFailed);
	const formattedViewers =
		activity.viewerCount != null
			? new Intl.NumberFormat(getFormattingLocale(), {notation: 'compact'}).format(activity.viewerCount)
			: null;

	const hasProgressRange =
		activity.type === ActivityTypes.LISTENING &&
		activity.startedAt != null &&
		activity.endsAt != null &&
		activity.endsAt > activity.startedAt;
	const durationMs = hasProgressRange ? activity.endsAt! - activity.startedAt! : 0;
	const progressElapsedMs = hasProgressRange ? Math.min(durationMs, Math.max(0, now - activity.startedAt!)) : 0;
	const progressPercent = hasProgressRange && durationMs > 0 ? (progressElapsedMs / durationMs) * 100 : 0;

	const elapsedDurationLabel =
		!hasProgressRange && activity.startedAt != null
			? i18n._(ELAPSED_TIME_DESCRIPTOR, {duration: formatDurationMs(Math.max(0, now - activity.startedAt))})
			: null;

	const isStreaming = activity.type === ActivityTypes.STREAMING;
	const isListening = activity.type === ActivityTypes.LISTENING;

	return (
		<div className={styles.card} data-flx="user.profile.rich-presence-card.card">
			<div className={styles.headerRow} data-flx="user.profile.rich-presence-card.header-row">
				<div className={styles.headerStart} data-flx="user.profile.rich-presence-card.header-start">
					{renderHeaderIcon(activity)}
					<span className={styles.headerLabel} data-flx="user.profile.rich-presence-card.header-label">
						{headerLabel}
					</span>
					{isStreaming && <LiveBadge showTooltip={false} data-flx="user.profile.rich-presence-card.live-badge" />}
				</div>
				{formattedViewers && (
					<Tooltip
						text={i18n._(VIEWERS_ARIA_DESCRIPTOR, {count: formattedViewers})}
						data-flx="user.profile.rich-presence-card.viewer-tooltip"
					>
						<span className={styles.viewerBadge} data-flx="user.profile.rich-presence-card.viewer-badge">
							<EyeIcon
								className={styles.viewerIcon}
								aria-hidden="true"
								data-flx="user.profile.rich-presence-card.eye-icon"
							/>
							<span data-flx="user.profile.rich-presence-card.viewer-count">{formattedViewers}</span>
						</span>
					</Tooltip>
				)}
			</div>

			{isStreaming ? (
				<>
					<button
						type="button"
						className={clsx(styles.streamPreviewButton, !activity.url && styles.streamPreviewButtonStatic)}
						onClick={activity.url ? handleOpenExternal : undefined}
						disabled={!activity.url}
						aria-label={activity.url ? getActionButtonLabel(i18n, activity) : headerLabel}
						data-flx="user.profile.rich-presence-card.stream-preview-button"
					>
						{showArtwork ? (
							<img
								src={activity.imageUrl!}
								alt={activity.details ?? activity.name}
								className={styles.streamPreviewImg}
								onError={handleImageError}
								data-flx="user.profile.rich-presence-card.stream-preview-img"
							/>
						) : (
							<div
								className={styles.streamPreviewFallback}
								data-flx="user.profile.rich-presence-card.stream-preview-fallback"
							>
								<TwitchLogoIcon
									weight="fill"
									className={styles.artworkFallbackIcon}
									aria-hidden="true"
									data-flx="user.profile.rich-presence-card.stream-preview-fallback-icon"
								/>
							</div>
						)}
					</button>
					<div className={styles.detailsColumn} data-flx="user.profile.rich-presence-card.stream-details-column">
						<span className={styles.primaryTextClamp} data-flx="user.profile.rich-presence-card.stream-title">
							{activity.details ?? activity.name}
						</span>
						{activity.state && (
							<span className={styles.secondaryText} data-flx="user.profile.rich-presence-card.stream-game">
								{activity.state}
							</span>
						)}
						{elapsedDurationLabel && (
							<span className={styles.tertiaryText} data-flx="user.profile.rich-presence-card.stream-elapsed">
								{elapsedDurationLabel}
							</span>
						)}
					</div>
				</>
			) : (
				<div className={styles.mediaRow} data-flx="user.profile.rich-presence-card.media-row">
					<div
						className={activity.providerId === 'steam' ? styles.artworkSteam : styles.artworkSquare}
						data-flx="user.profile.rich-presence-card.artwork"
					>
						{showArtwork ? (
							<img
								src={activity.imageUrl!}
								alt={activity.album ?? activity.details ?? activity.name}
								className={styles.artworkImg}
								onError={handleImageError}
								data-flx="user.profile.rich-presence-card.artwork-img"
							/>
						) : (
							<ActivityArtworkFallback
								isListening={isListening}
								data-flx="user.profile.rich-presence-card.activity-artwork-fallback"
							/>
						)}
					</div>
					<div className={styles.detailsColumn} data-flx="user.profile.rich-presence-card.details-column">
						<span className={styles.primaryText} data-flx="user.profile.rich-presence-card.primary-text">
							{isListening ? (activity.details ?? activity.name) : activity.name}
						</span>
						{isListening && activity.state && (
							<span className={styles.secondaryText} data-flx="user.profile.rich-presence-card.secondary-text">
								{activity.state}
							</span>
						)}
						{!isListening && activity.details && (
							<span className={styles.secondaryText} data-flx="user.profile.rich-presence-card.playing-details">
								{activity.details}
							</span>
						)}
						{isListening && activity.album && (
							<span className={styles.tertiaryText} data-flx="user.profile.rich-presence-card.album-text">
								{activity.album}
							</span>
						)}
						{elapsedDurationLabel && (
							<span className={styles.tertiaryText} data-flx="user.profile.rich-presence-card.elapsed-text">
								{elapsedDurationLabel}
							</span>
						)}
					</div>
				</div>
			)}

			{hasProgressRange && (
				<div className={styles.progressSection} data-flx="user.profile.rich-presence-card.progress-section">
					<div className={styles.progressTrack} data-flx="user.profile.rich-presence-card.progress-track">
						<div
							className={clsx(styles.progressFill, activity.providerId === 'spotify' && styles.progressFillSpotify)}
							style={{width: `${progressPercent.toFixed(2)}%`}}
							data-flx="user.profile.rich-presence-card.progress-fill"
						/>
					</div>
					<div className={styles.timestampsRow} data-flx="user.profile.rich-presence-card.timestamps-row">
						<span data-flx="user.profile.rich-presence-card.elapsed-timestamp">
							{formatDurationMs(progressElapsedMs)}
						</span>
						<span data-flx="user.profile.rich-presence-card.duration-timestamp">{formatDurationMs(durationMs)}</span>
					</div>
				</div>
			)}

			{activity.url && (
				<div className={styles.actionRow} data-flx="user.profile.rich-presence-card.action-row">
					<Button
						compact
						fitContainer
						variant="secondary"
						onClick={handleOpenExternal}
						leftIcon={
							<ArrowSquareOutIcon
								className={styles.actionIcon}
								aria-hidden="true"
								data-flx="user.profile.rich-presence-card.action-icon"
							/>
						}
						className={styles.actionButton}
						data-flx="user.profile.rich-presence-card.action-button"
					>
						{getActionButtonLabel(i18n, activity)}
					</Button>
				</div>
			)}
		</div>
	);
});
