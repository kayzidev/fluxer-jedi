// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/auth/flow/InstanceSelector.module.css';
import {
	JEDI_DEFAULT_INSTANCE_HOST,
	JEDI_DEFAULT_INSTANCE_NAME,
} from '@app/features/auth/flow/instance_selector/JediDefaultInstance';
import {remFromPx} from '@app/features/theme/layout/RemFromPx';
import FocusRing from '@app/features/ui/focus_ring/FocusRing';
import {ArrowRightIcon} from '@app/features/ui/icons/DirectionalIcons';
import FluxerLogoAsset from '@app/media/images/fluxer-logo-color.svg?react';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';

const USE_INSTANCE_DESCRIPTOR = msg({
	message: 'Use {name} on {domain}',
	comment:
		'Accessible label for a known authentication instance option. Preserve {name} and {domain}. Code inserts them.',
});

interface JediInstanceRowProps {
	readonly disabled: boolean;
	readonly onSelect: () => void;
}

export function JediInstanceRow({disabled, onSelect}: JediInstanceRowProps) {
	const {i18n} = useLingui();
	return (
		<div
			className={styles.instanceRow}
			role="listitem"
			data-flx="auth.flow.instance-selector.jedi-instance-row.instance-row"
		>
			<FocusRing offset={-2} data-flx="auth.flow.instance-selector.jedi-instance-row.focus-ring">
				<button
					type="button"
					className={styles.instanceOption}
					onClick={onSelect}
					disabled={disabled}
					aria-label={i18n._(USE_INSTANCE_DESCRIPTOR, {
						name: JEDI_DEFAULT_INSTANCE_NAME,
						domain: JEDI_DEFAULT_INSTANCE_HOST,
					})}
					data-step-focus="true"
					data-flx="auth.flow.instance-selector.jedi-instance-row.button.select-jedi"
				>
					<span className={styles.instanceLogo} data-flx="auth.flow.instance-selector.jedi-instance-row.instance-logo">
						<FluxerLogoAsset
							role="img"
							aria-label={JEDI_DEFAULT_INSTANCE_NAME}
							data-flx="auth.flow.instance-selector.jedi-instance-row.img"
						/>
					</span>
					<span className={styles.instanceMeta} data-flx="auth.flow.instance-selector.jedi-instance-row.instance-meta">
						<span
							className={styles.instanceName}
							data-flx="auth.flow.instance-selector.jedi-instance-row.instance-name"
						>
							{JEDI_DEFAULT_INSTANCE_NAME}
						</span>
						<span
							className={styles.instanceDomain}
							data-flx="auth.flow.instance-selector.jedi-instance-row.instance-domain"
						>
							{JEDI_DEFAULT_INSTANCE_HOST}
						</span>
					</span>
					<ArrowRightIcon
						size={remFromPx(17)}
						weight="bold"
						className={styles.instanceArrow}
						data-flx="auth.flow.instance-selector.jedi-instance-row.instance-arrow"
					/>
				</button>
			</FocusRing>
		</div>
	);
}
