// SPDX-License-Identifier: AGPL-3.0-or-later

import {Nagbar} from '@app/features/app/components/layout/Nagbar';
import {NagbarButton} from '@app/features/app/components/layout/NagbarButton';
import {NagbarContent} from '@app/features/app/components/layout/NagbarContent';
import {NAGBAR_TONES, NagbarToneKind} from '@app/features/app/components/layout/NagbarTones';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import Authentication from '@app/features/auth/state/Authentication';
import * as ConnectionCommands from '@app/features/connection/commands/ConnectionCommands';
import {DiscordClaimModal} from '@app/features/guild/components/modals/DiscordClaimModal';
import DiscordClaimState from '@app/features/guild/state/DiscordClaimState';
import SelectedGuild from '@app/features/navigation/state/SelectedGuild';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useState} from 'react';

const LINK_DISCORD_MESSAGE_DESCRIPTOR = msg({
	message: 'Arriving from Discord? Link your Discord account to reclaim your imported messages, roles, and profile.',
	comment: 'Nagbar body inviting users in a migrated guild to link their Discord OAuth account.',
});
const LINK_DISCORD_BUTTON_DESCRIPTOR = msg({
	message: 'Link Discord',
	comment: 'Nagbar button label to start Discord OAuth connection for account recovery.',
});
const CLAIM_ACCOUNT_WITH_MESSAGES_DESCRIPTOR = msg({
	message: 'Discord profile "{username}" matched with {count} imported messages. Reclaim your messages and roles?',
	comment: 'Nagbar body when a linked Discord account matches imported messages. username and count are inserted.',
});
const CLAIM_ACCOUNT_PROFILE_ONLY_DESCRIPTOR = msg({
	message: 'Discord profile "{username}" matched on this community. Restore your roles and profile?',
	comment: 'Nagbar body when a linked Discord account matches roles/nickname without messages. username is inserted.',
});
const CLAIM_ACCOUNT_BUTTON_DESCRIPTOR = msg({
	message: 'Reclaim account',
	comment: 'Nagbar button label that opens the Discord account recovery modal.',
});

export const DiscordClaimNagbar = observer(({isMobile}: {isMobile: boolean}) => {
	const {i18n} = useLingui();
	const userId = Authentication.currentUserId;
	const guildId = SelectedGuild.selectedGuildId;
	const status = DiscordClaimState.getStatus(userId, guildId);
	const [isAuthorizing, setIsAuthorizing] = useState(false);

	if (!userId || !guildId || !status?.enabled) {
		return null;
	}

	const handleDismiss = () => {
		DiscordClaimState.dismiss(userId, guildId);
	};

	if (!status.discord_connected) {
		const discordProvider = RuntimeConfig.connectionProviders.find((provider) => provider.id === 'discord') ?? null;
		if (!status.discord_provider_available || !discordProvider) {
			return null;
		}
		const handleLinkDiscord = async () => {
			if (isAuthorizing) return;
			setIsAuthorizing(true);
			try {
				await ConnectionCommands.authorizeOAuthConnection(i18n, discordProvider);
			} finally {
				setIsAuthorizing(false);
			}
		};
		return (
			<Nagbar
				isMobile={isMobile}
				backgroundColor={NAGBAR_TONES[NagbarToneKind.BRAND].backgroundColor}
				textColor={NAGBAR_TONES[NagbarToneKind.BRAND].textColor}
				onDismiss={handleDismiss}
				dismissible={true}
				data-flx="app.app-layout.nagbars.discord-claim-nagbar.nagbar"
			>
				<NagbarContent
					isMobile={isMobile}
					onDismiss={handleDismiss}
					message={i18n._(LINK_DISCORD_MESSAGE_DESCRIPTOR)}
					actions={
						<NagbarButton
							isMobile={isMobile}
							onClick={handleLinkDiscord}
							submitting={isAuthorizing}
							disabled={isAuthorizing}
							data-flx="app.app-layout.nagbars.discord-claim-nagbar.nagbar-button.link-discord"
						>
							{i18n._(LINK_DISCORD_BUTTON_DESCRIPTOR)}
						</NagbarButton>
					}
					data-flx="app.app-layout.nagbars.discord-claim-nagbar.nagbar-content"
				/>
			</Nagbar>
		);
	}

	const claim = status.claim;
	if (!claim || claim.already_claimed_by_me || claim.claimed_by_other) {
		return null;
	}

	const handleOpenModal = () => {
		ModalCommands.push(
			modal(() => (
				<DiscordClaimModal
					guildId={guildId}
					data-flx="app.app-layout.nagbars.discord-claim-nagbar.handle-open-modal.discord-claim-modal"
				/>
			)),
		);
	};

	const displayName = claim.display_name || claim.username;
	const message =
		claim.message_count > 0
			? i18n._(CLAIM_ACCOUNT_WITH_MESSAGES_DESCRIPTOR, {
					username: displayName,
					count: claim.message_count,
				})
			: i18n._(CLAIM_ACCOUNT_PROFILE_ONLY_DESCRIPTOR, {
					username: displayName,
				});

	return (
		<Nagbar
			isMobile={isMobile}
			backgroundColor={NAGBAR_TONES[NagbarToneKind.BRAND].backgroundColor}
			textColor={NAGBAR_TONES[NagbarToneKind.BRAND].textColor}
			onDismiss={handleDismiss}
			dismissible={true}
			data-flx="app.app-layout.nagbars.discord-claim-nagbar.nagbar"
		>
			<NagbarContent
				isMobile={isMobile}
				onDismiss={handleDismiss}
				message={message}
				actions={
					<NagbarButton
						isMobile={isMobile}
						onClick={handleOpenModal}
						data-flx="app.app-layout.nagbars.discord-claim-nagbar.nagbar-button.open-claim-modal"
					>
						{i18n._(CLAIM_ACCOUNT_BUTTON_DESCRIPTOR)}
					</NagbarButton>
				}
				data-flx="app.app-layout.nagbars.discord-claim-nagbar.nagbar-content"
			/>
		</Nagbar>
	);
});
