// SPDX-License-Identifier: AGPL-3.0-or-later

import * as VoiceSettingsCommands from '@app/features/voice/commands/VoiceSettingsCommands';
import VoiceSettings from '@app/features/voice/state/VoiceSettings';
import {prefetchDeepFilterAssets} from '@app/features/voice/utils/noise_suppression/DeepFilter';
import NoiseSuppressionAvailability from '@app/features/voice/utils/noise_suppression/NoiseSuppressionAvailability';
import {
	isNoiseSuppressionBackendSupported,
	VOICE_NOISE_SUPPRESSION_BACKENDS,
	type VoiceNoiseSuppressionBackend,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionBackends';
import {
	readNoiseSuppressionBackend,
	readRequestedNoiseSuppressionBackend,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionRuntime';
import {
	readNoiseSuppressionRuntimeCapabilities,
	supportsStereoCapture,
} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionSelection';
import type {NoiseSuppressionStrength} from '@app/features/voice/utils/noise_suppression/NoiseSuppressionStrength';
import {resolveVoiceProcessingFromStateForDeviceLabel} from '@app/features/voice/utils/VoiceProcessingProfile';

export function getNoiseSuppressionChoiceValues(): ReadonlyArray<VoiceNoiseSuppressionBackend> {
	const capabilities = readNoiseSuppressionRuntimeCapabilities();
	return VOICE_NOISE_SUPPRESSION_BACKENDS.filter((backend) =>
		isNoiseSuppressionBackendSupported(backend, capabilities),
	);
}

export function getSelectedNoiseSuppressionChoice(): VoiceNoiseSuppressionBackend {
	return readNoiseSuppressionBackend();
}

export function setNoiseSuppressionChoice(backend: VoiceNoiseSuppressionBackend): void {
	NoiseSuppressionAvailability.clearBackendFailure(backend);
	VoiceSettingsCommands.update({noiseSuppressionBackend: backend});
	prefetchDeepFilterAssets();
}

export function isNoiseSuppressionStrengthChoiceAvailable(): boolean {
	return readRequestedNoiseSuppressionBackend() === 'deep_filter';
}

export function getSelectedNoiseSuppressionStrength(): NoiseSuppressionStrength {
	return VoiceSettings.noiseSuppressionStrength;
}

export function setNoiseSuppressionStrengthChoice(strength: NoiseSuppressionStrength): void {
	VoiceSettingsCommands.update({noiseSuppressionStrength: strength});
}

export function isStereoMicrophoneChoiceAvailable(deviceLabel: string | null): boolean {
	return supportsStereoCapture(resolveVoiceProcessingFromStateForDeviceLabel(VoiceSettings, deviceLabel));
}

export function isStereoMicrophoneEnabled(): boolean {
	return VoiceSettings.getStereoMicrophone() === true;
}
