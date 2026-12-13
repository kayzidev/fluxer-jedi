// SPDX-License-Identifier: AGPL-3.0-or-later

import Authentication from '@app/features/auth/state/Authentication';
import Channels from '@app/features/channel/state/Channels';
import GatewaySessions from '@app/features/gateway/transport/GatewaySessionPool';
import {Logger} from '@app/features/platform/utils/AppLogger';
import MediaEngine from '@app/features/voice/engine/MediaEngineFacade';
import {JediVoiceAutoRejoin, type JediVoiceRejoinTarget} from '@app/features/voice/jedi/JediVoiceAutoRejoin';
import {getVoiceLeftByUserAt} from '@app/features/voice/jedi/JediVoiceUserLeave';
import CallState from '@app/features/voice/state/CallState';
import LocalVoiceState from '@app/features/voice/state/LocalVoiceState';
import {isGuildVoiceLikeChannelType} from '@fluxer/constants/src/ChannelConstants';
import {useEffect} from 'react';

const logger = new Logger('JediVoiceAutoRejoin');
const TICK_MS = 500;

function canRejoin(target: JediVoiceRejoinTarget): boolean {
	const channel = Channels.getChannel(target.channelId);
	if (!channel) return false;
	if (target.guildId === null) return CallState.hasActiveCall(target.channelId);
	return isGuildVoiceLikeChannelType(channel.type);
}

function rejoin(target: JediVoiceRejoinTarget): Promise<void> {
	return MediaEngine.restoreVoiceSessionSilently(
		{...target, selfStream: false, updatedAt: Date.now()},
		{restoreVideo: target.selfVideo, restoreStream: false},
	);
}

export function JediVoiceAutoRejoinManager(): null {
	useEffect(() => {
		const policy = new JediVoiceAutoRejoin({
			now: Date.now,
			isGatewayReady: () => GatewaySessions.foregroundConnection.isReady,
			getVoice: () => {
				const {connected, connecting, reconnecting, guildId, channelId, connectionId} = MediaEngine.connectionContext;
				return {connected, connecting: connecting || reconnecting, guildId, channelId, connectionId};
			},
			getUserId: () => Authentication.currentUserId,
			getSelfVideo: () => LocalVoiceState.getSelfVideo(),
			getUserLeftAt: getVoiceLeftByUserAt,
			canRejoin,
			rejoin,
			log: (message, data) => logger.info(message, data),
		});
		const timer = window.setInterval(() => policy.tick(), TICK_MS);
		return () => window.clearInterval(timer);
	}, []);
	return null;
}
