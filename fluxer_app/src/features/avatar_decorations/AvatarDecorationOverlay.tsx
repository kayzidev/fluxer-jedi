// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/avatar_decorations/AvatarDecoration.module.css';
import AvatarDecorationCatalog from '@app/features/avatar_decorations/AvatarDecorationCatalog';
import {observer} from 'mobx-react-lite';
import {useEffect} from 'react';

interface Props {
	id: string;
	animate?: boolean;
}

export const AvatarDecorationOverlay = observer(function AvatarDecorationOverlay({id, animate}: Props) {
	useEffect(() => {
		void AvatarDecorationCatalog.load();
	}, [id]);
	const item = AvatarDecorationCatalog.byId.get(id);
	if (!item) return null;
	return (
		<img
			alt=""
			aria-hidden
			className={styles.overlay}
			src={animate && item.animated_url ? item.animated_url : item.image_url}
			draggable={false}
			loading="lazy"
			data-flx="avatar-decorations.avatar-decoration-overlay.image"
		/>
	);
});
