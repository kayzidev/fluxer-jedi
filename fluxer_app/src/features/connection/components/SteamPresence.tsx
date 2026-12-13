// SPDX-License-Identifier: AGPL-3.0-or-later

import {SettingsSection} from '@app/features/app/components/dialogs/shared/SettingsSection';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import type {Connection} from '@app/features/connection/models/Connection';
import UserConnection from '@app/features/connection/state/UserConnection';
import Presence from '@app/features/presence/state/Presence';
import {Button} from '@app/features/ui/button/Button';
import {RichPresenceCard} from '@app/features/user/components/profile/RichPresenceCard';
import Users from '@app/features/user/state/Users';
import {ConnectionVisibilityFlags} from '@fluxer/constants/src/ConnectionConstants';
import {Trans} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';

interface Props {
	onLink: (providerId: string) => void;
	onEdit: (connection: Connection) => void;
}

export const SteamPresence = observer(({onLink, onEdit}: Props) => {
	const providers = RuntimeConfig.connectionProviders.filter((provider) => provider.steam);
	const provider = providers[0];
	const linked = UserConnection.getConnections().filter(
		(connection) => connection.verified && providers.some((item) => item.id === connection.providerId),
	);
	const visible = linked.some(
		(connection) => (connection.visibilityFlags & ConnectionVisibilityFlags.HIDE_ACTIVITY) === 0,
	);
	const user = Users.getCurrentUser();
	const activity =
		user && visible ? Presence.getActivities(user.id).find((item) => item.providerId === 'steam') : undefined;
	const first = linked[0];
	function content() {
		if (!provider)
			return (
				<p data-flx="connection.steam-presence.content.p">
					<Trans>Steam is not enabled on this instance.</Trans>
				</p>
			);
		if (!first)
			return (
				<Button onClick={() => onLink(provider.id)} data-flx="connection.steam-presence.content.button.link">
					<Trans>Link Steam</Trans>
				</Button>
			);
		if (!visible)
			return (
				<Button onClick={() => onEdit(first)} data-flx="connection.steam-presence.content.button.edit">
					<Trans>Steam activity hidden · Manage visibility</Trans>
				</Button>
			);
		if (activity)
			return <RichPresenceCard activity={activity} data-flx="connection.steam-presence.content.rich-presence-card" />;
		return (
			<p role="status" data-flx="connection.steam-presence.content.status">
				<Trans>Steam linked. No game detected. Check that your Steam game details are public.</Trans>
			</p>
		);
	}
	return (
		<SettingsSection
			id="steam-presence"
			linkable={false}
			title={<Trans>Steam game activity</Trans>}
			data-flx="connection.steam-presence.steam-presence"
			description={
				<Trans>
					Link once for web and desktop. Your current game appears on your profile while activity sharing is on.
				</Trans>
			}
		>
			{content()}
		</SettingsSection>
	);
});
