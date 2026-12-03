// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/avatar_decorations/AvatarDecoration.module.css';
import AvatarDecorationCatalog from '@app/features/avatar_decorations/AvatarDecorationCatalog';
import {AvatarDecorationOverlay} from '@app/features/avatar_decorations/AvatarDecorationOverlay';
import {Button} from '@app/features/ui/button/Button';
import {Input} from '@app/features/ui/components/form/FormInput';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useEffect, useState} from 'react';

const SEARCH_LABEL = msg({
	message: 'Search avatar decorations',
	comment: 'Search field for the avatar decoration catalog',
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
	useEffect(() => {
		void AvatarDecorationCatalog.load();
	}, []);
	const query = search.trim().toLowerCase();
	const matches = AvatarDecorationCatalog.items.filter((item) =>
		`${item.name} ${item.category}`.toLowerCase().includes(query),
	);
	if (AvatarDecorationCatalog.items.length === 0 && !selected) return null;

	return (
		<details className={styles.section} data-flx="avatar-decorations.avatar-decoration-picker.details">
			<summary data-flx="avatar-decorations.avatar-decoration-picker.summary">
				<Trans>Avatar decoration</Trans>
			</summary>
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
		</details>
	);
});
