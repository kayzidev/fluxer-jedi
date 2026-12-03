// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/channel/components/CompactMemberActivity.module.css';
import MemberSidebar from '@app/features/member/state/MemberSidebar';
import Presence from '@app/features/presence/state/Presence';
import {EMPTY_PRESENCE_ACTIVITIES, type PresenceActivity} from '@app/features/presence/types/PresenceActivity';
import {useTextOverflow} from '@app/features/ui/hooks/useTextOverflow';
import {Tooltip} from '@app/features/ui/tooltip/Tooltip';
import {ActivityTypes, isOfflineStatus, type StatusType} from '@fluxer/constants/src/StatusConstants';
import type {I18n} from '@lingui/core';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {
	BroadcastIcon,
	GameControllerIcon,
	HeadphonesIcon,
	SpotifyLogoIcon,
	TwitchLogoIcon,
} from '@phosphor-icons/react';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useRef} from 'react';

const LISTENING_TO_DESCRIPTOR = msg({
	message: 'Listening to {target}',
	comment: 'Compact activity line in member list for a user listening to music. Keep concise.',
});
const STREAMING_DESCRIPTOR = msg({
	message: 'Streaming {target}',
	comment: 'Compact activity line in member list for a user streaming live. Keep concise.',
});
const PLAYING_DESCRIPTOR = msg({
	message: 'Playing {target}',
	comment: 'Compact activity line in member list for a user playing a game. Keep concise.',
});
const WATCHING_DESCRIPTOR = msg({
	message: 'Watching {target}',
	comment: 'Compact activity line in member list for a user watching something. Keep concise.',
});

export function resolveMemberListActivities(params: {
	guildId?: string;
	channelId: string;
	userId: string;
	status?: StatusType;
}): ReadonlyArray<PresenceActivity> {
	const {guildId, channelId, userId, status} = params;
	if (status != null && isOfflineStatus(status)) {
		return EMPTY_PRESENCE_ACTIVITIES;
	}
	if (guildId) {
		const memberListActivities = MemberSidebar.getActivities(guildId, channelId, userId);
		if (memberListActivities !== undefined) {
			return memberListActivities;
		}
	}
	return Presence.getActivities(userId);
}

function formatCompactActivityLabel(i18n: I18n, activity: PresenceActivity): string {
	switch (activity.type) {
		case ActivityTypes.LISTENING:
			return i18n._(LISTENING_TO_DESCRIPTOR, {target: activity.details ?? activity.name});
		case ActivityTypes.STREAMING:
			return i18n._(STREAMING_DESCRIPTOR, {target: activity.state ?? activity.details ?? activity.name});
		case ActivityTypes.WATCHING:
			return i18n._(WATCHING_DESCRIPTOR, {target: activity.details ?? activity.name});
		default:
			return i18n._(PLAYING_DESCRIPTOR, {target: activity.name});
	}
}

function formatCompactActivityTooltip(i18n: I18n, activity: PresenceActivity): string {
	const base = formatCompactActivityLabel(i18n, activity);
	if (activity.type === ActivityTypes.LISTENING && activity.details && activity.state) {
		return `${activity.details} — ${activity.state}`;
	}
	if (activity.type === ActivityTypes.STREAMING && activity.details && activity.state) {
		return `${activity.details} (${activity.state})`;
	}
	return base;
}

function renderActivityIcon(activity: PresenceActivity): React.ReactNode {
	if (activity.providerId === 'spotify') {
		return (
			<SpotifyLogoIcon
				weight="fill"
				className={clsx(styles.icon, styles.iconSpotify)}
				aria-hidden="true"
				data-flx="channel.compact-member-activity.spotify-icon"
			/>
		);
	}
	if (activity.providerId === 'twitch') {
		return (
			<TwitchLogoIcon
				weight="fill"
				className={clsx(styles.icon, styles.iconTwitch)}
				aria-hidden="true"
				data-flx="channel.compact-member-activity.twitch-icon"
			/>
		);
	}
	if (activity.type === ActivityTypes.LISTENING) {
		return (
			<HeadphonesIcon
				weight="fill"
				className={clsx(styles.icon, styles.iconSpotify)}
				aria-hidden="true"
				data-flx="channel.compact-member-activity.headphones-icon"
			/>
		);
	}
	if (activity.type === ActivityTypes.STREAMING) {
		return (
			<BroadcastIcon
				weight="fill"
				className={clsx(styles.icon, styles.iconTwitch)}
				aria-hidden="true"
				data-flx="channel.compact-member-activity.broadcast-icon"
			/>
		);
	}
	return (
		<GameControllerIcon
			weight="fill"
			className={clsx(styles.icon, styles.iconSteam)}
			aria-hidden="true"
			data-flx="channel.compact-member-activity.game-controller-icon"
		/>
	);
}

interface CompactMemberActivityProps {
	activity: PresenceActivity;
	className?: string;
	iconOnly?: boolean;
}

export const CompactMemberActivity: React.FC<CompactMemberActivityProps> = observer(
	({activity, className, iconOnly = false}) => {
		const {i18n} = useLingui();
		const textRef = useRef<HTMLSpanElement>(null);
		const label = formatCompactActivityLabel(i18n, activity);
		const tooltipText = formatCompactActivityTooltip(i18n, activity);
		const isOverflowing = useTextOverflow(textRef, {content: label, measureTextRange: true});
		if (iconOnly) {
			return (
				<Tooltip text={tooltipText} data-flx="channel.compact-member-activity.icon-tooltip">
					<span className={styles.badgeOnly} data-flx="channel.compact-member-activity.badge-only">
						{renderActivityIcon(activity)}
					</span>
				</Tooltip>
			);
		}
		const content = (
			<div className={clsx(styles.container, className)} data-flx="channel.compact-member-activity.container">
				{renderActivityIcon(activity)}
				<span ref={textRef} className={styles.text} data-flx="channel.compact-member-activity.text">
					{label}
				</span>
			</div>
		);
		if (isOverflowing || tooltipText !== label) {
			return (
				<Tooltip text={tooltipText} data-flx="channel.compact-member-activity.tooltip">
					{content}
				</Tooltip>
			);
		}
		return content;
	},
);
