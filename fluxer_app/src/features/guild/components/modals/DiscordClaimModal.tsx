// SPDX-License-Identifier: AGPL-3.0-or-later

import {showGenericErrorModal} from '@app/features/app/components/alerts/GenericErrorModalCommands';
import * as Modal from '@app/features/app/components/dialogs/Modal';
import Authentication from '@app/features/auth/state/Authentication';
import styles from '@app/features/guild/components/modals/DiscordClaimModal.module.css';
import DiscordClaimState from '@app/features/guild/state/DiscordClaimState';
import Guilds from '@app/features/guild/state/Guilds';
import {CANCEL_DESCRIPTOR, SOMETHING_WENT_WRONG_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import {Logger} from '@app/features/platform/utils/AppLogger';
import * as FailureInspect from '@app/features/platform/utils/ResponseInspection';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {Switch} from '@app/features/ui/components/form/FormSwitch';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useCallback, useState} from 'react';

const logger = new Logger('DiscordClaimModal');

const MODAL_TITLE_DESCRIPTOR = msg({
	message: 'Reclaim your Discord account',
	comment: 'Modal title for reclaiming imported Discord messages, roles, and profile settings in a guild.',
});
const MODAL_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Choose which imported data from Discord to restore to your account in {guildName}.',
	comment: 'Modal description explaining what will be restored. guildName is the community name.',
});
const CLAIM_MESSAGES_LABEL_DESCRIPTOR = msg({
	message: 'Reclaim imported messages',
	comment: 'Switch label to reattribute imported Discord webhook messages to the current user.',
});
const CLAIM_MESSAGES_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Attach {count} imported messages to your Fluxer account so they show as yours and can be edited.',
	comment: 'Switch description for reclaiming imported messages. count is the number of imported messages.',
});
const RESTORE_ROLES_LABEL_DESCRIPTOR = msg({
	message: 'Restore community roles',
	comment: 'Switch label to restore mapped Discord roles on this community.',
});
const RESTORE_ROLES_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Assign your {count} roles from Discord.',
	comment: 'Switch description for restoring mapped Discord roles. count is the number of roles.',
});
const RESTORE_NICK_LABEL_DESCRIPTOR = msg({
	message: 'Restore community nickname',
	comment: 'Switch label to restore the user nickname from Discord in this community.',
});
const RESTORE_NICK_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Set your nickname in this community to "{nick}".',
	comment: 'Switch description showing the nickname that will be restored. nick is the Discord nickname.',
});
const RESTORE_DISPLAY_NAME_LABEL_DESCRIPTOR = msg({
	message: 'Restore global display name',
	comment: 'Switch label to copy the Discord global display name to the user Fluxer profile.',
});
const RESTORE_DISPLAY_NAME_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Set your Fluxer display name to "{displayName}".',
	comment:
		'Switch description showing the display name that will be restored. displayName is the Discord display name.',
});
const RESTORE_AVATAR_LABEL_DESCRIPTOR = msg({
	message: 'Restore profile avatar',
	comment: 'Switch label to copy the Discord avatar to the user Fluxer profile.',
});
const RESTORE_AVATAR_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Use your imported Discord avatar as your Fluxer profile picture.',
	comment: 'Switch description for restoring the Discord avatar.',
});
const CONFIRM_BUTTON_DESCRIPTOR = msg({
	message: 'Restore selected data',
	comment: 'Primary submit button label in the Discord account claim modal.',
});
const CLAIM_SUCCESS_TOAST_DESCRIPTOR = msg({
	message: 'Restored {messages} messages and {roles} roles from Discord.',
	comment: 'Success toast shown after reclaiming a Discord account. messages and roles are counts.',
});
const CLAIM_ERROR_FALLBACK_DESCRIPTOR = msg({
	message: "Couldn't complete the Discord account recovery.",
	comment: 'Fallback error message when Discord account recovery fails.',
});
const MESSAGE_COUNT_SUMMARY_DESCRIPTOR = msg({
	message: '{count} imported messages found',
	comment: 'Summary text showing how many imported Discord messages matched the user. count is a number.',
});

export const DiscordClaimModal = observer(({guildId}: {guildId: string}) => {
	const {i18n} = useLingui();
	const userId = Authentication.currentUserId;
	const guild = Guilds.getGuild(guildId);
	const status = DiscordClaimState.getStatus(userId, guildId);
	const claim = status?.claim ?? null;

	const [claimMessages, setClaimMessages] = useState(() => (claim?.message_count ?? 0) > 0);
	const [restoreRoles, setRestoreRoles] = useState(() => (claim?.role_ids.length ?? 0) > 0);
	const [restoreNick, setRestoreNick] = useState(() => Boolean(claim?.nick));
	const [restoreDisplayName, setRestoreDisplayName] = useState(() => Boolean(claim?.display_name));
	const [restoreAvatar, setRestoreAvatar] = useState(() => Boolean(claim?.has_avatar));
	const [submitting, setSubmitting] = useState(false);

	const handleSubmit = useCallback(async () => {
		if (!userId || !claim || submitting) return;
		setSubmitting(true);
		try {
			const result = await DiscordClaimState.executeClaim(userId, guildId, {
				claim_messages: claimMessages && claim.message_count > 0,
				restore_roles: restoreRoles && claim.role_ids.length > 0,
				restore_nick: restoreNick && Boolean(claim.nick),
				restore_display_name: restoreDisplayName && Boolean(claim.display_name),
				restore_avatar: restoreAvatar && claim.has_avatar,
			});
			ToastCommands.createToast({
				type: 'success',
				children: i18n._(CLAIM_SUCCESS_TOAST_DESCRIPTOR, {
					messages: result.reattributed_messages,
					roles: result.restored_roles.length,
				}),
			});
			ModalCommands.pop();
			void DiscordClaimState.fetchStatus(userId, guildId, true);
		} catch (error) {
			logger.error('Failed to claim Discord account:', error);
			const errorMessage = FailureInspect.failureMessage(error);
			showGenericErrorModal({
				title: () => i18n._(SOMETHING_WENT_WRONG_DESCRIPTOR),
				message: () => errorMessage ?? i18n._(CLAIM_ERROR_FALLBACK_DESCRIPTOR),
				dataFlx: 'guild.discord-claim-modal.error-modal',
			});
		} finally {
			setSubmitting(false);
		}
	}, [
		userId,
		claim,
		submitting,
		guildId,
		claimMessages,
		restoreRoles,
		restoreNick,
		restoreDisplayName,
		restoreAvatar,
		i18n,
	]);

	if (!claim || !guild) return null;

	const hasAnyOptionSelected =
		(claimMessages && claim.message_count > 0) ||
		(restoreRoles && claim.role_ids.length > 0) ||
		(restoreNick && Boolean(claim.nick)) ||
		(restoreDisplayName && Boolean(claim.display_name)) ||
		(restoreAvatar && claim.has_avatar);

	const primaryName = claim.display_name || claim.username;
	const usernameHandle = `@${claim.username}`;

	return (
		<Modal.Root size="medium" centered data-flx="guild.discord-claim-modal.modal-root">
			<Modal.Header title={i18n._(MODAL_TITLE_DESCRIPTOR)} data-flx="guild.discord-claim-modal.modal-header" />
			<Modal.Content data-flx="guild.discord-claim-modal.modal-content">
				<div className={styles.container} data-flx="guild.discord-claim-modal.container">
					<Modal.Description data-flx="guild.discord-claim-modal.modal-description">
						{i18n._(MODAL_DESCRIPTION_DESCRIPTOR, {guildName: guild.name})}
					</Modal.Description>

					<div className={styles.summaryCard} data-flx="guild.discord-claim-modal.summary-card">
						<div className={styles.identityRow} data-flx="guild.discord-claim-modal.identity-row">
							<span className={styles.displayName} data-flx="guild.discord-claim-modal.display-name">
								{primaryName}
							</span>
							<span className={styles.username} data-flx="guild.discord-claim-modal.username">
								{usernameHandle}
							</span>
						</div>
						{claim.message_count > 0 && (
							<span className={styles.metaText} data-flx="guild.discord-claim-modal.message-count">
								{i18n._(MESSAGE_COUNT_SUMMARY_DESCRIPTOR, {count: claim.message_count})}
							</span>
						)}
						{claim.role_names.length > 0 && (
							<div className={styles.rolesList} data-flx="guild.discord-claim-modal.roles-list">
								{claim.role_names.map((roleName, index) => (
									<span
										key={`${claim.role_ids[index] ?? roleName}`}
										className={styles.roleChip}
										data-flx="guild.discord-claim-modal.role-chip"
									>
										{roleName}
									</span>
								))}
							</div>
						)}
					</div>

					<div className={styles.optionsList} data-flx="guild.discord-claim-modal.options-list">
						{claim.message_count > 0 && (
							<Switch
								label={i18n._(CLAIM_MESSAGES_LABEL_DESCRIPTOR)}
								description={i18n._(CLAIM_MESSAGES_DESCRIPTION_DESCRIPTOR, {count: claim.message_count})}
								value={claimMessages}
								onChange={setClaimMessages}
								data-flx="guild.discord-claim-modal.switch.claim-messages"
							/>
						)}
						{claim.role_ids.length > 0 && (
							<Switch
								label={i18n._(RESTORE_ROLES_LABEL_DESCRIPTOR)}
								description={i18n._(RESTORE_ROLES_DESCRIPTION_DESCRIPTOR, {count: claim.role_ids.length})}
								value={restoreRoles}
								onChange={setRestoreRoles}
								data-flx="guild.discord-claim-modal.switch.restore-roles"
							/>
						)}
						{claim.nick && (
							<Switch
								label={i18n._(RESTORE_NICK_LABEL_DESCRIPTOR)}
								description={i18n._(RESTORE_NICK_DESCRIPTION_DESCRIPTOR, {nick: claim.nick})}
								value={restoreNick}
								onChange={setRestoreNick}
								data-flx="guild.discord-claim-modal.switch.restore-nick"
							/>
						)}
						{claim.display_name && (
							<Switch
								label={i18n._(RESTORE_DISPLAY_NAME_LABEL_DESCRIPTOR)}
								description={i18n._(RESTORE_DISPLAY_NAME_DESCRIPTION_DESCRIPTOR, {
									displayName: claim.display_name,
								})}
								value={restoreDisplayName}
								onChange={setRestoreDisplayName}
								data-flx="guild.discord-claim-modal.switch.restore-display-name"
							/>
						)}
						{claim.has_avatar && (
							<Switch
								label={i18n._(RESTORE_AVATAR_LABEL_DESCRIPTOR)}
								description={i18n._(RESTORE_AVATAR_DESCRIPTION_DESCRIPTOR)}
								value={restoreAvatar}
								onChange={setRestoreAvatar}
								data-flx="guild.discord-claim-modal.switch.restore-avatar"
							/>
						)}
					</div>
				</div>
			</Modal.Content>
			<Modal.Footer data-flx="guild.discord-claim-modal.modal-footer">
				<Button
					onClick={() => ModalCommands.pop()}
					variant="secondary"
					disabled={submitting}
					data-flx="guild.discord-claim-modal.button.cancel"
				>
					{i18n._(CANCEL_DESCRIPTOR)}
				</Button>
				<Button
					onClick={handleSubmit}
					variant="primary"
					submitting={submitting}
					disabled={submitting || !hasAnyOptionSelected}
					data-flx="guild.discord-claim-modal.button.confirm"
				>
					{i18n._(CONFIRM_BUTTON_DESCRIPTOR)}
				</Button>
			</Modal.Footer>
		</Modal.Root>
	);
});
