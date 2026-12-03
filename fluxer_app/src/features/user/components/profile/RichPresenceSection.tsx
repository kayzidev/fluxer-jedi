// SPDX-License-Identifier: AGPL-3.0-or-later

import Presence from '@app/features/presence/state/Presence';
import {RichPresenceCard} from '@app/features/user/components/profile/RichPresenceCard';
import styles from '@app/features/user/components/profile/RichPresenceCard.module.css';
import {observer} from 'mobx-react-lite';
import type React from 'react';

interface RichPresenceSectionProps {
	userId: string;
}

export const RichPresenceSection: React.FC<RichPresenceSectionProps> = observer(({userId}) => {
	const activities = Presence.getActivities(userId);
	if (activities.length === 0) {
		return null;
	}
	return (
		<div className={styles.section} data-flx="user.profile.rich-presence-section.section">
			{activities.map((activity) => (
				<RichPresenceCard
					key={`${activity.providerId}:${activity.type}:${activity.name}`}
					activity={activity}
					data-flx="user.profile.rich-presence-section.rich-presence-card"
				/>
			))}
		</div>
	);
});
