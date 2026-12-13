// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Fluxer Jedi: silently put people back in their voice channel after the
 * instance restarts (deploy). The whole instance runs in one container, so a
 * deploy drops the gateway and LiveKit together; the server forgets the voice
 * state and the client treats that as a server-side kick. This policy remembers
 * the channel when the gateway drops mid-call and rejoins as soon as it is back.
 *
 * Pure state machine, driven by `tick()`: no app imports, so it is unit-tested.
 */

const CAPTURE_WINDOW_MS = 30_000;
const REJOIN_WINDOW_MS = 5 * 60_000;
const MAX_ATTEMPTS = 8;
const BASE_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 15_000;

export interface JediVoiceSnapshot {
	connected: boolean;
	connecting: boolean;
	guildId: string | null;
	channelId: string | null;
	connectionId: string | null;
}

export interface JediVoiceRejoinTarget {
	userId: string;
	guildId: string | null;
	channelId: string;
	selfVideo: boolean;
}

export interface JediVoiceAutoRejoinDeps {
	now: () => number;
	isGatewayReady: () => boolean;
	getVoice: () => JediVoiceSnapshot;
	getUserId: () => string | null;
	getSelfVideo: () => boolean;
	getUserLeftAt: () => number | null;
	canRejoin: (target: JediVoiceRejoinTarget) => boolean;
	rejoin: (target: JediVoiceRejoinTarget) => Promise<void>;
	log?: (message: string, data?: Record<string, unknown>) => void;
}

interface LastActive extends JediVoiceRejoinTarget {
	connectionId: string | null;
	seenAt: number;
}

interface Pending extends LastActive {
	since: number;
	attempts: number;
	nextAttemptAt: number;
}

export class JediVoiceAutoRejoin {
	private lastActive: LastActive | null = null;
	private pending: Pending | null = null;
	private wasReady = false;
	private handledUserLeftAt: number | null;
	private inFlight = false;

	constructor(private readonly deps: JediVoiceAutoRejoinDeps) {
		this.wasReady = deps.isGatewayReady();
		this.handledUserLeftAt = deps.getUserLeftAt();
	}

	get pendingChannelId(): string | null {
		return this.pending?.channelId ?? null;
	}

	tick(): void {
		const now = this.deps.now();
		const ready = this.deps.isGatewayReady();
		const voice = this.deps.getVoice();
		const userId = this.deps.getUserId();

		const userLeftAt = this.deps.getUserLeftAt();
		if (userLeftAt !== null && userLeftAt !== this.handledUserLeftAt) {
			this.handledUserLeftAt = userLeftAt;
			this.lastActive = null;
			this.cancel('user left voice');
		}

		if (this.pending && this.pending.userId !== userId) {
			this.cancel('account changed');
		}

		if (voice.connected && voice.channelId && userId) {
			if (this.pending && voice.connectionId !== this.pending.connectionId) {
				const sameChannel = voice.channelId === this.pending.channelId;
				this.log(sameChannel ? 'Voice rejoined after instance restart' : 'User joined another channel');
				this.pending = null;
			}
			this.lastActive = {
				userId,
				guildId: voice.guildId,
				channelId: voice.channelId,
				connectionId: voice.connectionId,
				selfVideo: this.deps.getSelfVideo(),
				seenAt: now,
			};
		}

		if (this.wasReady && !ready) this.capture(now);
		this.wasReady = ready;

		if (this.pending) this.maybeRejoin(now, ready, voice);
	}

	private capture(now: number): void {
		const last = this.lastActive;
		if (!last || now - last.seenAt > CAPTURE_WINDOW_MS) return;
		if (this.pending?.channelId === last.channelId) return;
		this.pending = {...last, since: now, attempts: 0, nextAttemptAt: 0};
		this.log('Gateway dropped during a voice call, will rejoin', {channelId: last.channelId});
	}

	private maybeRejoin(now: number, ready: boolean, voice: JediVoiceSnapshot): void {
		const pending = this.pending;
		if (!pending) return;
		if (now - pending.since > REJOIN_WINDOW_MS || pending.attempts >= MAX_ATTEMPTS) {
			this.cancel('gave up');
			return;
		}
		if (!ready || this.inFlight || voice.connecting || voice.connected) return;
		if (now < pending.nextAttemptAt) return;
		const target: JediVoiceRejoinTarget = {
			userId: pending.userId,
			guildId: pending.guildId,
			channelId: pending.channelId,
			selfVideo: pending.selfVideo,
		};
		if (!this.deps.canRejoin(target)) return;
		pending.attempts += 1;
		pending.nextAttemptAt =
			now + Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * 2 ** Math.min(pending.attempts, 4));
		this.inFlight = true;
		this.log('Rejoining voice channel after instance restart', {
			channelId: target.channelId,
			attempt: pending.attempts,
		});
		void this.deps
			.rejoin(target)
			.catch((error: unknown) => this.log('Voice rejoin attempt failed', {error: String(error)}))
			.finally(() => {
				this.inFlight = false;
			});
	}

	private cancel(reason: string): void {
		if (!this.pending) return;
		this.log('Voice auto-rejoin cancelled', {reason, channelId: this.pending.channelId});
		this.pending = null;
	}

	private log(message: string, data?: Record<string, unknown>): void {
		this.deps.log?.(message, data);
	}
}
