// SPDX-License-Identifier: AGPL-3.0-or-later

import {Button} from '@app/features/ui/button/Button';
import styles from '@app/features/user/components/modals/tabs/components/VadThresholdLevelIndicator.module.css';
import {useMicTestLevels} from '@app/features/user/components/modals/tabs/hooks/MicTestLevelStore';
import type {MicTestController} from '@app/features/user/components/modals/tabs/hooks/useMicTest';
import {
	getLocalSpeakingThresholdRms,
	getLocalSpeakingThresholdSliderValue,
	SPEAKING_LOCAL_RELEASE_MS,
} from '@app/features/voice/engine/VoiceSpeakingThreshold';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {useRef} from 'react';

const INPUT_LEVEL_DESCRIPTOR = msg({
	message: 'Microphone level compared with the activity threshold',
	comment: 'Accessible label for a live meter shown under the voice activity threshold slider.',
});

type IndicatorState = 'idle' | 'measuring' | 'detected' | 'silent';

interface VadThresholdLevelIndicatorProps {
	micTest: MicTestController;
	threshold: number;
}

export function VadThresholdLevelIndicator({micTest, threshold}: VadThresholdLevelIndicatorProps) {
	const {i18n} = useLingui();
	const {isTesting, isStarting, levels, start, stop} = micTest;
	const {gateRms} = useMicTestLevels(levels);
	const lastAboveRef = useRef(0);
	const now = performance.now();
	const thresholdRms = getLocalSpeakingThresholdRms(threshold);
	if (isTesting && gateRms !== null && gateRms >= thresholdRms) lastAboveRef.current = now;
	const levelValue = isTesting && gateRms !== null ? getLocalSpeakingThresholdSliderValue(gateRms) : 0;
	let state: IndicatorState = 'idle';
	if (isTesting) {
		if (gateRms === null) state = 'measuring';
		else if (now - lastAboveRef.current < SPEAKING_LOCAL_RELEASE_MS) state = 'detected';
		else state = 'silent';
	}
	return (
		<div className={styles.root} data-state={state} data-flx="user.vad-threshold-level-indicator.root">
			<div
				className={styles.track}
				role="meter"
				aria-label={i18n._(INPUT_LEVEL_DESCRIPTOR)}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(levelValue)}
				data-flx="user.vad-threshold-level-indicator.track"
			>
				<div
					className={styles.fill}
					style={{inlineSize: `${levelValue}%`}}
					data-flx="user.vad-threshold-level-indicator.fill"
				/>
				<div
					className={styles.thresholdMark}
					style={{insetInlineStart: `${threshold}%`}}
					data-flx="user.vad-threshold-level-indicator.threshold-mark"
				/>
			</div>
			<div className={styles.footer} data-flx="user.vad-threshold-level-indicator.footer">
				<span className={styles.status} data-flx="user.vad-threshold-level-indicator.status">
					{state === 'idle' && <Trans>Start a mic test to see your level against the threshold.</Trans>}
					{state === 'measuring' && <Trans>Measuring your microphone…</Trans>}
					{state === 'detected' && <Trans>Voice detected: you are transmitting.</Trans>}
					{state === 'silent' && <Trans>Below the threshold: you are not transmitting.</Trans>}
				</span>
				<Button
					small={true}
					variant="secondary"
					submitting={isStarting}
					onClick={isTesting ? stop : start}
					data-flx="user.vad-threshold-level-indicator.toggle-mic-test"
				>
					{isTesting ? <Trans>Stop test</Trans> : <Trans>Test mic</Trans>}
				</Button>
			</div>
		</div>
	);
}
