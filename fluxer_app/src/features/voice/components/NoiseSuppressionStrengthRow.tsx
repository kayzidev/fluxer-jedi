// SPDX-License-Identifier: AGPL-3.0-or-later

import type {ComboboxOption} from '@app/features/ui/components/form/FormCombobox';
import {CompactComboboxRow} from '@app/features/user/components/modals/tabs/components/CompactComboboxRow';
import {
	getSelectedNoiseSuppressionStrength,
	isNoiseSuppressionStrengthChoiceAvailable,
	setNoiseSuppressionStrengthChoice,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionChoices';
import {
	getNoiseSuppressionStrengthLabel,
	NOISE_SUPPRESSION_STRENGTH_DESCRIPTION_DESCRIPTOR,
	NOISE_SUPPRESSION_STRENGTH_DESCRIPTOR,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionLabels';
import {
	NOISE_SUPPRESSION_STRENGTHS,
	type NoiseSuppressionStrength,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionStrength';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';

interface NoiseSuppressionStrengthRowProps {
	controlWidth: 'small' | 'medium';
	dataFlx: string;
}

export const NoiseSuppressionStrengthRow = observer(({controlWidth, dataFlx}: NoiseSuppressionStrengthRowProps) => {
	const {i18n} = useLingui();
	if (!isNoiseSuppressionStrengthChoiceAvailable()) return null;
	const options: Array<ComboboxOption<NoiseSuppressionStrength>> = NOISE_SUPPRESSION_STRENGTHS.map((strength) => ({
		value: strength,
		label: getNoiseSuppressionStrengthLabel(i18n, strength),
	}));
	return (
		<CompactComboboxRow<NoiseSuppressionStrength>
			label={i18n._(NOISE_SUPPRESSION_STRENGTH_DESCRIPTOR)}
			description={i18n._(NOISE_SUPPRESSION_STRENGTH_DESCRIPTION_DESCRIPTOR)}
			value={getSelectedNoiseSuppressionStrength()}
			options={options}
			onChange={setNoiseSuppressionStrengthChoice}
			isSearchable={false}
			controlWidth={controlWidth}
			dataFlx={dataFlx}
			data-flx="voice.noise-suppression-strength-row.compact-combobox-row.set-noise-suppression-strength-choice"
		/>
	);
});
