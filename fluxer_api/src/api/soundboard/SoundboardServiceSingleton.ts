// SPDX-License-Identifier: AGPL-3.0-or-later

import {getGatewayService, getMediaService} from '@app/api/middleware/ServiceRegistry';
import {getChannelRepository, getStorageService} from '@app/api/middleware/ServiceSingletons';
import {singleton} from '@app/api/middleware/Singleton';
import {SoundboardRepository} from '@app/api/soundboard/SoundboardRepository';
import {SoundboardService} from '@app/api/soundboard/SoundboardService';

export const getSoundboardService = singleton(
	() =>
		new SoundboardService(
			new SoundboardRepository(),
			getStorageService(),
			getMediaService(),
			getGatewayService(),
			getChannelRepository(),
		),
);
