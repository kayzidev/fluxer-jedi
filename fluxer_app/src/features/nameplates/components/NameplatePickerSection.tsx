// SPDX-License-Identifier: AGPL-3.0-or-later

import {ConfirmModal} from '@app/features/app/components/dialogs/ConfirmModal';
import * as NameplateCommands from '@app/features/nameplates/commands/NameplateCommands';
import {CustomNameplateModal} from '@app/features/nameplates/components/CustomNameplateModal';
import {NameplateLayer} from '@app/features/nameplates/components/NameplateLayer';
import styles from '@app/features/nameplates/components/NameplatePickerSection.module.css';
import NameplateCatalog from '@app/features/nameplates/state/NameplateCatalog';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {Input} from '@app/features/ui/components/form/FormInput';
import {RadioGroup} from '@app/features/ui/radio_group/RadioGroup';
import {useAutoplayExpandedProfileAnimations} from '@app/features/user/hooks/useAutoplayExpandedProfileAnimations';
import type {User} from '@app/features/user/models/User';
import * as AvatarUtils from '@app/features/user/utils/AvatarUtils';
import * as NicknameUtils from '@app/features/user/utils/NicknameUtils';
import {DON_T_SHOW_DESCRIPTOR, USE_GLOBAL_PROFILE_DESCRIPTOR} from '@app/features/user/utils/UserMessageDescriptors';
import type {NameplateDefinition} from '@fluxer/constants/src/NameplateConstants';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {CloudArrowDownIcon, PencilSimpleIcon, PlusIcon, TrashIcon} from '@phosphor-icons/react';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useEffect, useMemo, useState} from 'react';

export type NameplateSelectionMode = 'inherit' | 'custom' | 'unset';

const TITLE_DESCRIPTOR = msg({
	message: 'Member list nameplate',
	comment: 'Section title for choosing a member list nameplate style in user profile settings.',
});
const SUBTITLE_DESCRIPTOR = msg({
	message: 'Customize the background banner behind your name in the right member list.',
	comment: 'Helper subtitle explaining what the member list nameplate customizes.',
});
const ADD_STYLE_DESCRIPTOR = msg({
	message: 'New style',
	comment: 'Admin button label to create a new custom nameplate style.',
});
const IMPORT_ELWEY_DESCRIPTOR = msg({
	message: 'Import from Elwey',
	comment: 'Admin button label to sync the full animated nameplate catalog from elwey.fr.',
});
const IMPORT_ELWEY_SUCCESS_DESCRIPTOR = msg({
	message: 'Elwey catalog synced: {imported} added, {updated} updated',
	comment: 'Toast shown after syncing nameplates from elwey.fr. Preserve {imported} and {updated}.',
});
const IMPORT_ELWEY_ERROR_DESCRIPTOR = msg({
	message: 'Could not import nameplates from elwey.fr. Try again later.',
	comment: 'Toast shown when fetching the elwey.fr nameplates catalog fails.',
});
const ALL_CATEGORY_DESCRIPTOR = msg({
	message: 'All',
	comment: 'Filter pill showing all nameplate categories.',
});
const NONE_OPTION_DESCRIPTOR = msg({
	message: 'None',
	comment: 'Card label to clear the active nameplate.',
});
const SEARCH_PLACEHOLDER_DESCRIPTOR = msg({
	message: 'Search nameplates...',
	comment: 'Placeholder for filtering the nameplate gallery.',
});
const LIVE_PREVIEW_DESCRIPTOR = msg({
	message: 'Member list preview',
	comment: 'Label above the live member list preview inside profile settings.',
});
const ONLINE_PREVIEW_DESCRIPTOR = msg({
	message: 'Online',
	comment: 'Subtitle shown under the display name in the member list preview.',
});
const MODE_LABEL_DESCRIPTOR = msg({
	message: 'Nameplate mode selection',
	comment: 'Aria label for the per-guild nameplate mode radio group.',
});
const MODE_INHERIT_DESC_DESCRIPTOR = msg({
	message: 'Show your global nameplate in this community',
	comment: 'Description for inheriting the global profile nameplate in a community.',
});
const MODE_CUSTOM_LABEL_DESCRIPTOR = msg({
	message: 'Choose a custom nameplate',
	comment: 'Option label for picking a community-specific nameplate.',
});
const MODE_CUSTOM_DESC_DESCRIPTOR = msg({
	message: 'Pick a dedicated nameplate style for this community',
	comment: 'Description for picking a community-specific nameplate.',
});
const MODE_UNSET_DESC_DESCRIPTOR = msg({
	message: 'Hide your nameplate in this community, ignoring your global profile',
	comment: 'Description for hiding the global nameplate in a community.',
});
const DELETE_TITLE_DESCRIPTOR = msg({
	message: 'Delete custom nameplate',
	comment: 'Confirmation modal title when deleting a custom nameplate style.',
});
const DELETE_CONFIRM_DESCRIPTOR = msg({
	message: 'Delete',
	comment: 'Primary button label to confirm deleting a custom nameplate.',
});
const DELETE_DESC_DESCRIPTOR = msg({
	message: 'Are you sure you want to delete "{name}"? Members currently using it will fall back to no nameplate.',
	comment: 'Confirmation description when deleting a custom nameplate. Preserve {name}.',
});
const DELETED_TOAST_DESCRIPTOR = msg({
	message: 'Custom nameplate deleted',
	comment: 'Toast notification after deleting a custom nameplate.',
});

interface NameplatePickerSectionProps {
	user: User;
	selectedNameplateId: string | null;
	globalNameplateId: string | null;
	isPerGuildProfile: boolean;
	mode: NameplateSelectionMode;
	onModeChange: (mode: NameplateSelectionMode) => void;
	onSelectNameplate: (nameplateId: string | null) => void;
	previewDisplayName?: string;
	disabled?: boolean;
}

export const NameplatePickerSection: React.FC<NameplatePickerSectionProps> = observer(
	({
		user,
		selectedNameplateId,
		globalNameplateId,
		isPerGuildProfile,
		mode,
		onModeChange,
		onSelectNameplate,
		previewDisplayName,
		disabled = false,
	}) => {
		const {i18n} = useLingui();
		const allowAnimations = useAutoplayExpandedProfileAnimations();
		const [activeCategory, setActiveCategory] = useState<string>('__all__');
		const [searchQuery, setSearchQuery] = useState('');
		const [hoveredId, setHoveredId] = useState<string | null>(null);
		const [isImportingElwey, setIsImportingElwey] = useState(false);
		const isStaff = user.isStaff();
		const canManageNameplate = (item: NameplateDefinition): boolean =>
			!item.builtin && (isStaff || (item.created_by !== undefined && item.created_by === user.id));

		useEffect(() => {
			void NameplateCatalog.ensureLoaded();
		}, []);

		const allNameplates = NameplateCatalog.items;
		const categories = NameplateCatalog.categories;

		const filteredNameplates = useMemo(() => {
			const query = searchQuery.trim().toLowerCase();
			return allNameplates.filter((item) => {
				if (activeCategory !== '__all__' && item.category !== activeCategory) {
					return false;
				}
				if (query.length > 0) {
					return item.name.toLowerCase().includes(query) || item.category.toLowerCase().includes(query);
				}
				return true;
			});
		}, [allNameplates, activeCategory, searchQuery]);

		let effectivePreviewId: string | null = selectedNameplateId;
		if (isPerGuildProfile) {
			if (mode === 'unset') {
				effectivePreviewId = null;
			} else if (mode === 'inherit') {
				effectivePreviewId = globalNameplateId;
			}
		}
		const previewNameplate = NameplateCatalog.getById(effectivePreviewId);
		const showGallery = !isPerGuildProfile || mode === 'custom';

		const handleOpenCreateModal = useCallback(() => {
			ModalCommands.push(
				modal(() => (
					<CustomNameplateModal
						onSaved={(saved) => {
							if (isPerGuildProfile && mode !== 'custom') {
								onModeChange('custom');
							}
							onSelectNameplate(saved.id);
						}}
						data-flx="nameplates.nameplate-picker-section.handle-open-create-modal.custom-nameplate-modal"
					/>
				)),
			);
		}, [isPerGuildProfile, mode, onModeChange, onSelectNameplate]);

		const handleImportElwey = useCallback(async () => {
			setIsImportingElwey(true);
			try {
				const result = await NameplateCommands.importFromElwey();
				ToastCommands.createToast({
					type: 'success',
					children: i18n._(IMPORT_ELWEY_SUCCESS_DESCRIPTOR, {
						imported: result.imported,
						updated: result.updated,
					}),
				});
			} catch {
				ToastCommands.createToast({
					type: 'error',
					children: i18n._(IMPORT_ELWEY_ERROR_DESCRIPTOR),
				});
			} finally {
				setIsImportingElwey(false);
			}
		}, [i18n]);

		const handleOpenEditModal = useCallback((nameplate: NameplateDefinition, event: React.MouseEvent) => {
			event.stopPropagation();
			ModalCommands.push(
				modal(() => (
					<CustomNameplateModal
						existing={nameplate}
						data-flx="nameplates.nameplate-picker-section.handle-open-edit-modal.custom-nameplate-modal"
					/>
				)),
			);
		}, []);

		const handleConfirmDelete = useCallback(
			(nameplate: NameplateDefinition, event: React.MouseEvent) => {
				event.stopPropagation();
				ModalCommands.push(
					modal(() => (
						<ConfirmModal
							title={i18n._(DELETE_TITLE_DESCRIPTOR)}
							description={i18n._(DELETE_DESC_DESCRIPTOR, {name: nameplate.name})}
							primaryText={i18n._(DELETE_CONFIRM_DESCRIPTOR)}
							primaryVariant="danger"
							onPrimary={async () => {
								await NameplateCommands.deleteNameplate(nameplate.id);
								if (selectedNameplateId === nameplate.id) {
									onSelectNameplate(null);
								}
								ToastCommands.createToast({type: 'success', children: i18n._(DELETED_TOAST_DESCRIPTOR)});
							}}
							data-flx="nameplates.nameplate-picker-section.handle-confirm-delete.confirm-modal"
						/>
					)),
				);
			},
			[i18n, selectedNameplateId, onSelectNameplate],
		);

		const avatarUrl = AvatarUtils.getUserAvatarURL({id: user.id, avatar: user.avatar}, false, 64);
		const displayName = previewDisplayName || NicknameUtils.getNickname(user);

		return (
			<div className={styles.section} data-flx="nameplates.nameplate-picker-section.root">
				<div className={styles.headerRow} data-flx="nameplates.nameplate-picker-section.header">
					<div className={styles.headerText} data-flx="nameplates.nameplate-picker-section.header-text">
						<span className={styles.title} data-flx="nameplates.nameplate-picker-section.title">
							{i18n._(TITLE_DESCRIPTOR)}
						</span>
						<span className={styles.subtitle} data-flx="nameplates.nameplate-picker-section.subtitle">
							{i18n._(SUBTITLE_DESCRIPTOR)}
						</span>
					</div>
					<div className={styles.headerActions} data-flx="nameplates.nameplate-picker-section.header-actions">
						{isStaff && (
							<Button
								type="button"
								variant="secondary"
								submitting={isImportingElwey}
								onClick={() => void handleImportElwey()}
								disabled={disabled || isImportingElwey}
								data-flx="nameplates.nameplate-picker-section.import-elwey"
							>
								<CloudArrowDownIcon
									size={14}
									weight="bold"
									data-flx="nameplates.nameplate-picker-section.cloud-arrow-down-icon"
								/>
								<span data-flx="nameplates.nameplate-picker-section.span">{i18n._(IMPORT_ELWEY_DESCRIPTOR)}</span>
							</Button>
						)}
						<Button
							type="button"
							variant="secondary"
							onClick={handleOpenCreateModal}
							disabled={disabled}
							data-flx="nameplates.nameplate-picker-section.add-style"
						>
							<PlusIcon size={14} weight="bold" data-flx="nameplates.nameplate-picker-section.plus-icon" />
							<span data-flx="nameplates.nameplate-picker-section.span">{i18n._(ADD_STYLE_DESCRIPTOR)}</span>
						</Button>
					</div>
				</div>

				{isPerGuildProfile && (
					<div className={styles.modeGroup} data-flx="nameplates.nameplate-picker-section.mode-group">
						<RadioGroup
							value={mode}
							onChange={(value) => onModeChange(value as NameplateSelectionMode)}
							aria-label={i18n._(MODE_LABEL_DESCRIPTOR)}
							disabled={disabled}
							options={[
								{
									value: 'inherit',
									name: i18n._(USE_GLOBAL_PROFILE_DESCRIPTOR),
									desc: i18n._(MODE_INHERIT_DESC_DESCRIPTOR),
								},
								{
									value: 'custom',
									name: i18n._(MODE_CUSTOM_LABEL_DESCRIPTOR),
									desc: i18n._(MODE_CUSTOM_DESC_DESCRIPTOR),
								},
								{
									value: 'unset',
									name: i18n._(DON_T_SHOW_DESCRIPTOR),
									desc: i18n._(MODE_UNSET_DESC_DESCRIPTOR),
								},
							]}
							data-flx="nameplates.nameplate-picker-section.radio-group.mode-change"
						/>
					</div>
				)}

				<div className={styles.livePreviewCard} data-flx="nameplates.nameplate-picker-section.live-preview-card">
					<span className={styles.livePreviewLabel} data-flx="nameplates.nameplate-picker-section.live-preview-label">
						{i18n._(LIVE_PREVIEW_DESCRIPTOR)}
					</span>
					<div className={styles.livePreviewRow} data-flx="nameplates.nameplate-picker-section.live-preview-row">
						{previewNameplate && (
							<NameplateLayer
								nameplate={previewNameplate}
								animated={allowAnimations}
								data-flx="nameplates.nameplate-picker-section.nameplate-layer"
							/>
						)}
						<img
							src={avatarUrl}
							alt=""
							className={styles.livePreviewAvatar}
							data-flx="nameplates.nameplate-picker-section.live-preview-avatar"
						/>
						<div className={styles.livePreviewMeta} data-flx="nameplates.nameplate-picker-section.live-preview-meta">
							<span
								className={clsx(styles.livePreviewName, previewNameplate && styles.livePreviewNameShadow)}
								data-flx="nameplates.nameplate-picker-section.live-preview-name"
							>
								{displayName}
							</span>
							<span
								className={styles.livePreviewStatus}
								data-flx="nameplates.nameplate-picker-section.live-preview-status"
							>
								{i18n._(ONLINE_PREVIEW_DESCRIPTOR)}
							</span>
						</div>
					</div>
				</div>

				{showGallery && (
					<>
						<div className={styles.toolbar} data-flx="nameplates.nameplate-picker-section.toolbar">
							<Input
								value={searchQuery}
								onChange={(event) => setSearchQuery(event.target.value)}
								placeholder={i18n._(SEARCH_PLACEHOLDER_DESCRIPTOR)}
								disabled={disabled}
								data-flx="nameplates.nameplate-picker-section.search"
							/>
							<div className={styles.categoryPills} data-flx="nameplates.nameplate-picker-section.categories">
								<button
									type="button"
									className={clsx(styles.pill, activeCategory === '__all__' && styles.pillActive)}
									onClick={() => setActiveCategory('__all__')}
									data-flx="nameplates.nameplate-picker-section.pill.set-active-category.button"
								>
									<span data-flx="nameplates.nameplate-picker-section.span--2">{i18n._(ALL_CATEGORY_DESCRIPTOR)}</span>
								</button>
								{categories.map((category) => (
									<button
										key={category}
										type="button"
										className={clsx(styles.pill, activeCategory === category && styles.pillActive)}
										onClick={() => setActiveCategory(category)}
										data-flx="nameplates.nameplate-picker-section.pill.set-active-category.button--2"
									>
										<span data-flx="nameplates.nameplate-picker-section.span--3">{category}</span>
									</button>
								))}
							</div>
						</div>

						<div className={styles.grid} data-flx="nameplates.nameplate-picker-section.grid">
							<div className={styles.cardWrapper} data-flx="nameplates.nameplate-picker-section.card-wrapper">
								<button
									type="button"
									disabled={disabled}
									className={clsx(styles.card, styles.cardNone, selectedNameplateId === null && styles.cardSelected)}
									onClick={() => onSelectNameplate(null)}
									data-flx="nameplates.nameplate-picker-section.none-card"
								>
									<span className={styles.cardNoneLabel} data-flx="nameplates.nameplate-picker-section.card-none-label">
										{i18n._(NONE_OPTION_DESCRIPTOR)}
									</span>
								</button>
							</div>
							{filteredNameplates.map((item) => {
								const isSelected = selectedNameplateId === item.id;
								const isHovered = hoveredId === item.id;
								const animateTile = allowAnimations && (item.kind !== 'video' || isSelected || isHovered);
								return (
									<div
										key={item.id}
										className={styles.cardWrapper}
										data-flx="nameplates.nameplate-picker-section.card-wrapper--2"
									>
										<button
											type="button"
											disabled={disabled}
											className={clsx(styles.card, isSelected && styles.cardSelected)}
											onClick={() => onSelectNameplate(item.id)}
											onMouseEnter={() => setHoveredId(item.id)}
											onMouseLeave={() => setHoveredId((current) => (current === item.id ? null : current))}
											data-flx="nameplates.nameplate-picker-section.item-card"
										>
											<NameplateLayer
												nameplate={item}
												animated={animateTile}
												data-flx="nameplates.nameplate-picker-section.nameplate-layer--2"
											/>
											<div className={styles.cardContent} data-flx="nameplates.nameplate-picker-section.card-content">
												<span className={styles.cardName} data-flx="nameplates.nameplate-picker-section.card-name">
													{item.name}
												</span>
												<span className={styles.cardMeta} data-flx="nameplates.nameplate-picker-section.card-meta">
													{item.category}
												</span>
											</div>
										</button>
										{canManageNameplate(item) && (
											<div className={styles.adminActions} data-flx="nameplates.nameplate-picker-section.admin-actions">
												<button
													type="button"
													className={styles.adminIconButton}
													onClick={(event) => handleOpenEditModal(item, event)}
													aria-label={`Edit ${item.name}`}
													data-flx="nameplates.nameplate-picker-section.admin-icon-button.open-edit-modal"
												>
													<PencilSimpleIcon
														size={12}
														weight="bold"
														data-flx="nameplates.nameplate-picker-section.pencil-simple-icon"
													/>
												</button>
												<button
													type="button"
													className={clsx(styles.adminIconButton, styles.adminDeleteButton)}
													onClick={(event) => handleConfirmDelete(item, event)}
													aria-label={`Delete ${item.name}`}
													data-flx="nameplates.nameplate-picker-section.admin-icon-button.confirm-delete"
												>
													<TrashIcon
														size={12}
														weight="bold"
														data-flx="nameplates.nameplate-picker-section.trash-icon"
													/>
												</button>
											</div>
										)}
									</div>
								);
							})}
						</div>
					</>
				)}
			</div>
		);
	},
);
