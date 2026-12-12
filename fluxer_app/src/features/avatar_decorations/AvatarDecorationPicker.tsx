// SPDX-License-Identifier: AGPL-3.0-or-later

import {ConfirmModal} from '@app/features/app/components/dialogs/ConfirmModal';
import styles from '@app/features/avatar_decorations/AvatarDecoration.module.css';
import AvatarDecorationCatalog from '@app/features/avatar_decorations/AvatarDecorationCatalog';
import {AvatarDecorationOverlay} from '@app/features/avatar_decorations/AvatarDecorationOverlay';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {Input} from '@app/features/ui/components/form/FormInput';
import Users from '@app/features/user/state/Users';
import {AvatarDecorationImport} from '@fluxer/schema/src/domains/instance/AvatarDecorationSchemas';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {CloudArrowDownIcon, TrashIcon, UploadSimpleIcon} from '@phosphor-icons/react';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useEffect, useRef, useState} from 'react';

const SEARCH_LABEL = msg({
	message: 'Search avatar decorations',
	comment: 'Search field for the avatar decoration catalog',
});
const IMPORT_ELWEY_DESCRIPTOR = msg({
	message: 'Import from Elwey',
	comment: 'Button label to import avatar decorations catalog from elwey.fr',
});
const IMPORT_JSON_DESCRIPTOR = msg({
	message: 'Import JSON',
	comment: 'Button label to import avatar decorations from a catalog.json file',
});
const CLEAR_CATALOG_DESCRIPTOR = msg({
	message: 'Clear catalog',
	comment: 'Button label to clear the avatar decorations catalog',
});
const IMPORT_ELWEY_SUCCESS_DESCRIPTOR = msg({
	message: 'Imported {imported} avatar decorations ({updated} updated).',
	comment: 'Toast shown after importing avatar decorations from elwey.fr',
});
const IMPORT_ELWEY_ERROR_DESCRIPTOR = msg({
	message: 'Could not import avatar decorations from Elwey.',
	comment: 'Error toast shown when importing avatar decorations from elwey.fr fails',
});
const IMPORT_JSON_SUCCESS_DESCRIPTOR = msg({
	message: 'Imported {count} avatar decorations from JSON.',
	comment: 'Toast shown after replacing the avatar decoration catalog from a JSON file',
});
const IMPORT_JSON_ERROR_DESCRIPTOR = msg({
	message: 'Invalid avatar decorations catalog JSON.',
	comment: 'Error toast shown when uploading an invalid avatar decorations catalog JSON file',
});
const CLEAR_TITLE_DESCRIPTOR = msg({
	message: 'Clear avatar decorations catalog',
	comment: 'Confirmation modal title when clearing the avatar decorations catalog',
});
const CLEAR_DESC_DESCRIPTOR = msg({
	message: 'Remove all avatar decorations from this instance catalog?',
	comment: 'Confirmation modal body when clearing the avatar decorations catalog',
});
const CLEAR_CONFIRM_DESCRIPTOR = msg({
	message: 'Clear',
	comment: 'Confirm button label when clearing the avatar decorations catalog',
});
const CLEAR_SUCCESS_DESCRIPTOR = msg({
	message: 'Avatar decorations catalog cleared.',
	comment: 'Toast shown after clearing the avatar decorations catalog',
});
const PAGE_SIZE = 48;

interface Props {
	selected: string | null;
	avatarUrl: string;
	disabled: boolean;
	onSelect: (id: string | null) => void;
}

export const AvatarDecorationPicker = observer(function AvatarDecorationPicker({
	selected,
	avatarUrl,
	disabled,
	onSelect,
}: Props) {
	const {i18n} = useLingui();
	const [search, setSearch] = useState('');
	const [limit, setLimit] = useState(PAGE_SIZE);
	const [isImportingElwey, setIsImportingElwey] = useState(false);
	const [isImportingJson, setIsImportingJson] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const isStaff = Users.currentUser?.isStaff() ?? false;

	useEffect(() => {
		void AvatarDecorationCatalog.load();
	}, []);

	const handleImportElwey = useCallback(async () => {
		setIsImportingElwey(true);
		try {
			const result = await AvatarDecorationCatalog.importFromElwey();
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

	const handleJsonFileChange = useCallback(
		async (event: React.ChangeEvent<HTMLInputElement>) => {
			const file = event.target.files?.[0];
			event.target.value = '';
			if (!file) return;
			setIsImportingJson(true);
			try {
				const rawText = await file.text();
				const parsed = AvatarDecorationImport.safeParse(JSON.parse(rawText));
				if (!parsed.success) {
					ToastCommands.createToast({
						type: 'error',
						children: i18n._(IMPORT_JSON_ERROR_DESCRIPTOR),
					});
					return;
				}
				const catalog = await AvatarDecorationCatalog.replaceCatalog(parsed.data);
				ToastCommands.createToast({
					type: 'success',
					children: i18n._(IMPORT_JSON_SUCCESS_DESCRIPTOR, {count: catalog.items.length}),
				});
			} catch {
				ToastCommands.createToast({
					type: 'error',
					children: i18n._(IMPORT_JSON_ERROR_DESCRIPTOR),
				});
			} finally {
				setIsImportingJson(false);
			}
		},
		[i18n],
	);

	const handleClearCatalog = useCallback(() => {
		ModalCommands.push(
			modal(() => (
				<ConfirmModal
					title={i18n._(CLEAR_TITLE_DESCRIPTOR)}
					description={i18n._(CLEAR_DESC_DESCRIPTOR)}
					primaryText={i18n._(CLEAR_CONFIRM_DESCRIPTOR)}
					primaryVariant="danger"
					onPrimary={async () => {
						await AvatarDecorationCatalog.replaceCatalog({items: []});
						if (selected !== null) {
							onSelect(null);
						}
						ToastCommands.createToast({
							type: 'success',
							children: i18n._(CLEAR_SUCCESS_DESCRIPTOR),
						});
					}}
					data-flx="avatar-decorations.avatar-decoration-picker.clear-confirm-modal"
				/>
			)),
		);
	}, [i18n, onSelect, selected]);

	const query = search.trim().toLowerCase();
	const matches = AvatarDecorationCatalog.items.filter((item) =>
		`${item.name} ${item.category}`.toLowerCase().includes(query),
	);
	const isBusy = isImportingElwey || isImportingJson;

	return (
		<details className={styles.section} data-flx="avatar-decorations.avatar-decoration-picker.details">
			<summary data-flx="avatar-decorations.avatar-decoration-picker.summary">
				<Trans>Avatar decoration</Trans>
			</summary>
			{isStaff && (
				<div className={styles.actions} data-flx="avatar-decorations.avatar-decoration-picker.actions">
					<Button
						type="button"
						variant="secondary"
						submitting={isImportingElwey}
						disabled={disabled || isBusy}
						onClick={() => void handleImportElwey()}
						data-flx="avatar-decorations.avatar-decoration-picker.import-elwey"
					>
						<CloudArrowDownIcon
							size={14}
							weight="bold"
							data-flx="avatar-decorations.avatar-decoration-picker.import-elwey-icon"
						/>
						<span data-flx="avatar-decorations.avatar-decoration-picker.import-elwey-label">
							{i18n._(IMPORT_ELWEY_DESCRIPTOR)}
						</span>
					</Button>
					<Button
						type="button"
						variant="secondary"
						submitting={isImportingJson}
						disabled={disabled || isBusy}
						onClick={() => fileInputRef.current?.click()}
						data-flx="avatar-decorations.avatar-decoration-picker.import-json"
					>
						<UploadSimpleIcon
							size={14}
							weight="bold"
							data-flx="avatar-decorations.avatar-decoration-picker.import-json-icon"
						/>
						<span data-flx="avatar-decorations.avatar-decoration-picker.import-json-label">
							{i18n._(IMPORT_JSON_DESCRIPTOR)}
						</span>
					</Button>
					<input
						ref={fileInputRef}
						type="file"
						accept=".json,application/json"
						className={styles.hiddenInput}
						onChange={(event) => void handleJsonFileChange(event)}
						data-flx="avatar-decorations.avatar-decoration-picker.file-input"
					/>
					{AvatarDecorationCatalog.items.length > 0 && (
						<Button
							type="button"
							variant="secondary"
							disabled={disabled || isBusy}
							onClick={handleClearCatalog}
							data-flx="avatar-decorations.avatar-decoration-picker.clear-catalog"
						>
							<TrashIcon size={14} weight="bold" data-flx="avatar-decorations.avatar-decoration-picker.clear-icon" />
							<span data-flx="avatar-decorations.avatar-decoration-picker.clear-label">
								{i18n._(CLEAR_CATALOG_DESCRIPTOR)}
							</span>
						</Button>
					)}
				</div>
			)}
			{AvatarDecorationCatalog.items.length === 0 ? (
				<p className={styles.empty} data-flx="avatar-decorations.avatar-decoration-picker.empty">
					<Trans>No avatar decorations imported yet. Import the Elwey catalog or upload a catalog.json file.</Trans>
				</p>
			) : (
				<>
					<Input
						value={search}
						aria-label={i18n._(SEARCH_LABEL)}
						placeholder={i18n._(SEARCH_LABEL)}
						onChange={(event) => {
							setSearch(event.target.value);
							setLimit(PAGE_SIZE);
						}}
						data-flx="avatar-decorations.avatar-decoration-picker.search"
					/>
					<div className={styles.grid} data-flx="avatar-decorations.avatar-decoration-picker.grid">
						<button
							type="button"
							className={styles.item}
							aria-pressed={selected === null}
							disabled={disabled}
							onClick={() => onSelect(null)}
							data-flx="avatar-decorations.avatar-decoration-picker.clear"
						>
							<Trans>No decoration</Trans>
						</button>
						{matches.slice(0, limit).map((item) => (
							<button
								key={item.id}
								type="button"
								className={styles.item}
								aria-pressed={selected === item.id}
								disabled={disabled}
								onClick={() => onSelect(item.id)}
								data-flx="avatar-decorations.avatar-decoration-picker.item"
							>
								<span className={styles.preview} data-flx="avatar-decorations.avatar-decoration-picker.preview">
									<img
										alt=""
										src={avatarUrl}
										className={styles.avatar}
										loading="lazy"
										data-flx="avatar-decorations.avatar-decoration-picker.avatar"
									/>
									<AvatarDecorationOverlay
										id={item.id}
										data-flx="avatar-decorations.avatar-decoration-picker.preview-overlay"
									/>
								</span>
								<span data-flx="avatar-decorations.avatar-decoration-picker.name">{item.name}</span>
							</button>
						))}
					</div>
					{matches.length > limit && (
						<Button
							type="button"
							onClick={() => setLimit((current) => current + PAGE_SIZE)}
							data-flx="avatar-decorations.avatar-decoration-picker.more"
						>
							<Trans>Show more</Trans>
						</Button>
					)}
				</>
			)}
		</details>
	);
});
