// SPDX-License-Identifier: AGPL-3.0-or-later

import {RESET_SLIDER_TO_DEFAULT_VALUE_DESCRIPTOR, Slider} from '@app/features/ui/components/Slider';
import {canResetSliderValue, SliderResetIconButton} from '@app/features/ui/components/slider/SliderResetIconButton';
import {formatRoundedPercentage} from '@app/features/ui/utils/PercentageFormatting';
import {getFormattingLocale} from '@app/features/user/utils/LocaleUtils';
import * as VoiceSettingsCommands from '@app/features/voice/commands/VoiceSettingsCommands';
import styles from '@app/features/voice/components/ManualMicGainSlider.module.css';
import VoiceSettings from '@app/features/voice/state/VoiceSettings';
import {VOICE_VOLUME_MAX_PERCENT} from '@app/features/voice/utils/VoiceVolumeUtils';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';

const MANUAL_MIC_GAIN_DESCRIPTOR = msg({
	message: 'Manual mic gain',
	comment: 'Label for the microphone gain slider shown when automatic gain control is turned off.',
});
const MANUAL_MIC_GAIN_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Automatic gain control is off, so set how loud your mic sounds yourself.',
	comment: 'Description for the manual microphone gain slider shown when automatic gain control is turned off.',
});

const UNITY_GAIN_PERCENT = 100;

interface ManualMicGainSliderProps {
	dataFlx: string;
}

export const ManualMicGainSlider = observer(({dataFlx}: ManualMicGainSliderProps) => {
	const {i18n} = useLingui();
	if (VoiceSettings.autoGainControl) return null;
	const inputVolume = VoiceSettings.inputVolume;
	const formatPercentage = (value: number) => formatRoundedPercentage(getFormattingLocale(), value);
	return (
		<div className={styles.root} data-flx={dataFlx}>
			<div className={styles.labelRow} data-flx="voice.manual-mic-gain-slider.label-row">
				<div className={styles.label} data-flx="voice.manual-mic-gain-slider.label">
					{i18n._(MANUAL_MIC_GAIN_DESCRIPTOR)}
				</div>
				<SliderResetIconButton
					canReset={canResetSliderValue(inputVolume, UNITY_GAIN_PERCENT)}
					onReset={() => VoiceSettingsCommands.update({inputVolume: UNITY_GAIN_PERCENT})}
					ariaLabel={i18n._(RESET_SLIDER_TO_DEFAULT_VALUE_DESCRIPTOR)}
					dataFlx="voice.manual-mic-gain-slider.reset-button"
					data-flx="voice.manual-mic-gain-slider.slider-reset-icon-button"
				/>
			</div>
			<p className={styles.description} data-flx="voice.manual-mic-gain-slider.description">
				{i18n._(MANUAL_MIC_GAIN_DESCRIPTION_DESCRIPTOR)}
			</p>
			<Slider
				value={inputVolume}
				defaultValue={inputVolume}
				factoryDefaultValue={UNITY_GAIN_PERCENT}
				minValue={0}
				maxValue={VOICE_VOLUME_MAX_PERCENT}
				step={1}
				markers={[0, 50, 100, 150, 200]}
				stickToMarkers={false}
				onMarkerRender={formatPercentage}
				onValueRender={formatPercentage}
				onValueChange={(value) => VoiceSettingsCommands.update({inputVolume: value})}
				data-flx="voice.manual-mic-gain-slider.slider"
			/>
		</div>
	);
});
