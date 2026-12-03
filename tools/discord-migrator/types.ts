// SPDX-License-Identifier: AGPL-3.0-or-later

export interface ExportManifest {
	version: 1;
	exportedAt: string;
	sourceGuildId: string;
	sourceGuildName: string;
	counts: {
		roles: number;
		channels: number;
		threads: number;
		emojis: number;
		stickers: number;
		messages: number;
		attachments: number;
		users: number;
	};
}

export interface ExportedGuild {
	id: string;
	name: string;
	description: string | null;
	icon: string | null;
	iconFile: string | null;
	banner: string | null;
	bannerFile: string | null;
	splash: string | null;
	splashFile: string | null;
	verification_level: number;
	default_message_notifications: number;
	explicit_content_filter: number;
	afk_channel_id: string | null;
	afk_timeout: number;
	system_channel_id: string | null;
	system_channel_flags: number;
	rules_channel_id: string | null;
	nsfw_level: number;
}

export interface ExportedRole {
	id: string;
	name: string;
	color: number;
	hoist: boolean;
	position: number;
	permissions: string;
	managed: boolean;
	mentionable: boolean;
	unicode_emoji: string | null;
	icon: string | null;
	iconFile: string | null;
}

export interface ExportedOverwrite {
	id: string;
	type: number;
	allow: string;
	deny: string;
}

export interface ExportedForumTag {
	id: string;
	name: string;
	moderated: boolean;
	emoji_id: string | null;
	emoji_name: string | null;
}

export interface ExportedChannel {
	id: string;
	type: number;
	name: string;
	position: number;
	parent_id: string | null;
	topic: string | null;
	nsfw: boolean;
	rate_limit_per_user: number;
	bitrate: number | null;
	user_limit: number | null;
	default_auto_archive_duration: number | null;
	default_thread_rate_limit_per_user: number | null;
	permission_overwrites: Array<ExportedOverwrite>;
	available_tags: Array<ExportedForumTag>;
}

export interface ExportedThread {
	id: string;
	type: number;
	name: string;
	parent_id: string;
	owner_id: string | null;
	rate_limit_per_user: number;
	applied_tags: Array<string>;
	archived: boolean;
	locked: boolean;
	auto_archive_duration: number | null;
	create_timestamp: string | null;
}

export interface ExportedEmoji {
	id: string;
	name: string;
	animated: boolean;
	file: string | null;
}

export interface ExportedSticker {
	id: string;
	name: string;
	description: string | null;
	tags: string;
	format_type: number;
	file: string | null;
}

export interface ExportedUser {
	id: string;
	username: string;
	displayName: string;
	bot: boolean;
	avatarUrl: string | null;
	avatarFile: string | null;
}

export interface ExportedGuildMember {
	id: string;
	username: string;
	displayName: string;
	nick: string | null;
	roles: Array<string>;
	joined_at: string | null;
	bot: boolean;
	avatarUrl: string | null;
	avatarFile: string | null;
	guildAvatarUrl: string | null;
	guildAvatarFile: string | null;
}

export interface ExportedAttachment {
	id: string;
	filename: string;
	content_type: string | null;
	size: number;
	url: string;
	description: string | null;
	spoiler: boolean;
	localFile: string | null;
}

export interface ExportedEmbedField {
	name: string;
	value: string;
	inline?: boolean;
}

export interface ExportedEmbed {
	type?: string;
	title?: string | null;
	description?: string | null;
	url?: string | null;
	timestamp?: string | null;
	color?: number | null;
	footer?: {text: string; icon_url?: string | null} | null;
	image?: {url: string} | null;
	thumbnail?: {url: string} | null;
	author?: {name: string; url?: string | null; icon_url?: string | null} | null;
	fields?: Array<ExportedEmbedField>;
}

export interface ExportedMessage {
	id: string;
	channel_id: string;
	type: number;
	author_id: string;
	author_name: string;
	author_avatar_url: string | null;
	author_bot: boolean;
	content: string;
	timestamp: string;
	edited_timestamp: string | null;
	pinned: boolean;
	flags: number;
	embeds: Array<ExportedEmbed>;
	attachments: Array<ExportedAttachment>;
	sticker_ids: Array<string>;
	referenced_message_id: string | null;
	referenced_channel_id: string | null;
	reactions: Array<{emoji: string; count: number}>;
}

export interface ImportState {
	version: 1;
	fluxerUrl: string;
	guildId: string | null;
	guildConfigured: boolean;
	roleMap: Record<string, string>;
	rolesPositioned: boolean;
	emojiMap: Record<string, string>;
	stickerMap: Record<string, string>;
	channelMap: Record<string, string>;
	forumTagMap: Record<string, Record<string, string>>;
	channelsPositioned: boolean;
	guildRefsUpdated: boolean;
	webhookMap: Record<string, string>;
	threadMap: Record<string, string>;
	messageMap: Record<string, string>;
	completedChannels: Array<string>;
	completedThreads: Array<string>;
}
