// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::{
    api::types::ConnectionProviderResponse,
    templates::{
        components::{
            form::{
                Checkbox, FORM_INPUT_CLASS, form_actions, form_field_group, select_input,
                submit_button, text_input,
            },
            section_card::section_card_with_description,
        },
        pages::{instance_config::ConfigForm, instance_registration::compact_copy_button},
    },
};
use maud::{Markup, PreEscaped, html};

pub const CONNECTION_PROVIDER_COUNT_FIELD: &str = "connection_provider_count";

pub fn connection_provider_field(index: usize, name: &str) -> String {
    format!("connection_provider_{index}_{name}")
}

const KIND_CHOICES: &[(&str, &str)] = &[
    ("oidc", "OpenID Connect"),
    ("oauth2", "OAuth 2.0"),
    ("steam", "Steam (OpenID 2.0)"),
];

struct ConnectionProviderPreset {
    id: &'static str,
    name: &'static str,
    kind: &'static str,
    scope: &'static str,
    issuer: &'static str,
    authorization_url: &'static str,
    token_url: &'static str,
    userinfo_url: &'static str,
    name_claim: &'static str,
    id_path: &'static str,
    name_path: &'static str,
    profile_url_template: &'static str,
    icon_url: &'static str,
    portal_url: &'static str,
}

const PROVIDER_PRESETS: &[ConnectionProviderPreset] = &[
    ConnectionProviderPreset {
        id: "spotify",
        name: "Spotify",
        kind: "oauth2",
        scope: "user-read-private user-read-currently-playing user-read-playback-state",
        issuer: "",
        authorization_url: "https://accounts.spotify.com/authorize",
        token_url: "https://accounts.spotify.com/api/token",
        userinfo_url: "https://api.spotify.com/v1/me",
        name_claim: "",
        id_path: "id",
        name_path: "display_name",
        profile_url_template: "https://open.spotify.com/user/{id}",
        icon_url: "https://open.spotifycdn.com/cdn/images/icons/Spotify_128.45316d66.png",
        portal_url: "https://developer.spotify.com/dashboard",
    },
    ConnectionProviderPreset {
        id: "twitch",
        name: "Twitch",
        kind: "oauth2",
        scope: "user:read:email",
        issuer: "",
        authorization_url: "https://id.twitch.tv/oauth2/authorize",
        token_url: "https://id.twitch.tv/oauth2/token",
        userinfo_url: "https://api.twitch.tv/helix/users",
        name_claim: "",
        id_path: "data.0.id",
        name_path: "data.0.login",
        profile_url_template: "https://twitch.tv/{name}",
        icon_url: "https://www.twitch.tv/apple-touch-icon.png",
        portal_url: "https://dev.twitch.tv/console/apps",
    },
    ConnectionProviderPreset {
        id: "steam",
        name: "Steam",
        kind: "steam",
        scope: "openid",
        issuer: "",
        authorization_url: "https://steamcommunity.com/openid/login",
        token_url: "",
        userinfo_url: "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/",
        name_claim: "",
        id_path: "",
        name_path: "",
        profile_url_template: "https://steamcommunity.com/profiles/{id}",
        icon_url: "https://store.steampowered.com/public/shared/images/responsive/share_steam_logo.png",
        portal_url: "https://steamcommunity.com/dev/apikey",
    },
    ConnectionProviderPreset {
        id: "github",
        name: "GitHub",
        kind: "oauth2",
        scope: "read:user",
        issuer: "",
        authorization_url: "https://github.com/login/oauth/authorize",
        token_url: "https://github.com/login/oauth/access_token",
        userinfo_url: "https://api.github.com/user",
        name_claim: "",
        id_path: "id",
        name_path: "login",
        profile_url_template: "https://github.com/{name}",
        icon_url: "https://github.githubassets.com/apple-touch-icon-114x114.png",
        portal_url: "https://github.com/settings/developers",
    },
    ConnectionProviderPreset {
        id: "discord",
        name: "Discord",
        kind: "oauth2",
        scope: "identify",
        issuer: "",
        authorization_url: "https://discord.com/oauth2/authorize",
        token_url: "https://discord.com/api/oauth2/token",
        userinfo_url: "https://discord.com/api/users/@me",
        name_claim: "",
        id_path: "id",
        name_path: "username",
        profile_url_template: "https://discord.com/users/{id}",
        icon_url: "https://cdn.prod.website-files.com/6257adef93867e50d84d30e2/62fddf0fde45a8baedcc7ee5_847541504914fd33810e70a0ea73177e%20(2)-1.png",
        portal_url: "https://discord.com/developers/applications",
    },
    ConnectionProviderPreset {
        id: "youtube",
        name: "YouTube",
        kind: "oauth2",
        scope: "https://www.googleapis.com/auth/youtube.readonly",
        issuer: "",
        authorization_url: "https://accounts.google.com/o/oauth2/v2/auth",
        token_url: "https://oauth2.googleapis.com/token",
        userinfo_url: "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
        name_claim: "",
        id_path: "items.0.id",
        name_path: "items.0.snippet.title",
        profile_url_template: "https://www.youtube.com/channel/{id}",
        icon_url: "https://www.gstatic.com/youtube/img/branding/favicon/favicon_144x144_v2.png",
        portal_url: "https://console.cloud.google.com/apis/credentials",
    },
    ConnectionProviderPreset {
        id: "kick",
        name: "Kick",
        kind: "oauth2",
        scope: "user:read",
        issuer: "",
        authorization_url: "https://id.kick.com/oauth/authorize",
        token_url: "https://id.kick.com/oauth/token",
        userinfo_url: "https://api.kick.com/public/v1/users",
        name_claim: "",
        id_path: "data.0.user_id",
        name_path: "data.0.name",
        profile_url_template: "https://kick.com/{name}",
        icon_url: "https://kick.com/apple-icon.png",
        portal_url: "https://kick.com/settings/developer",
    },
    ConnectionProviderPreset {
        id: "battlenet",
        name: "Battle.net",
        kind: "oauth2",
        scope: "openid",
        issuer: "",
        authorization_url: "https://oauth.battle.net/authorize",
        token_url: "https://oauth.battle.net/token",
        userinfo_url: "https://oauth.battle.net/oauth/userinfo",
        name_claim: "",
        id_path: "id",
        name_path: "battletag",
        profile_url_template: "",
        icon_url: "https://bnetaccount.akamaized.net/static/images/favicon-96x96.png",
        portal_url: "https://develop.battle.net/access/clients",
    },
    ConnectionProviderPreset {
        id: "reddit",
        name: "Reddit",
        kind: "oauth2",
        scope: "identity",
        issuer: "",
        authorization_url: "https://www.reddit.com/api/v1/authorize",
        token_url: "https://www.reddit.com/api/v1/access_token",
        userinfo_url: "https://oauth.reddit.com/api/v1/me",
        name_claim: "",
        id_path: "id",
        name_path: "name",
        profile_url_template: "https://www.reddit.com/user/{name}",
        icon_url: "https://www.redditstatic.com/desktop2x/img/favicon/apple-icon-180x180.png",
        portal_url: "https://www.reddit.com/prefs/apps",
    },
    ConnectionProviderPreset {
        id: "x",
        name: "X",
        kind: "oauth2",
        scope: "users.read tweet.read",
        issuer: "",
        authorization_url: "https://x.com/i/oauth2/authorize",
        token_url: "https://api.x.com/2/oauth2/token",
        userinfo_url: "https://api.x.com/2/users/me",
        name_claim: "",
        id_path: "data.id",
        name_path: "data.username",
        profile_url_template: "https://x.com/{name}",
        icon_url: "https://abs.twimg.com/responsive-web/client-web/icon-ios.77d25eba.png",
        portal_url: "https://developer.x.com/en/portal/dashboard",
    },
    ConnectionProviderPreset {
        id: "epic",
        name: "Epic Games",
        kind: "oauth2",
        scope: "basic_profile",
        issuer: "",
        authorization_url: "https://www.epicgames.com/id/authorize",
        token_url: "https://api.epicgames.dev/epic/oauth/v2/token",
        userinfo_url: "https://api.epicgames.dev/epic/oauth/v2/userInfo",
        name_claim: "",
        id_path: "sub",
        name_path: "preferred_username",
        profile_url_template: "",
        icon_url: "https://dev.epicgames.com/cosmos/static/favicons/apple-touch-icon.png",
        portal_url: "https://dev.epicgames.com/portal",
    },
    ConnectionProviderPreset {
        id: "gitlab",
        name: "GitLab",
        kind: "oidc",
        scope: "openid profile",
        issuer: "https://gitlab.com",
        authorization_url: "",
        token_url: "",
        userinfo_url: "",
        name_claim: "preferred_username",
        id_path: "",
        name_path: "",
        profile_url_template: "https://gitlab.com/{name}",
        icon_url: "https://about.gitlab.com/images/ico/favicon-192x192.png",
        portal_url: "https://gitlab.com/-/user_settings/applications",
    },
    ConnectionProviderPreset {
        id: "patreon",
        name: "Patreon",
        kind: "oauth2",
        scope: "identity",
        issuer: "",
        authorization_url: "https://www.patreon.com/oauth2/authorize",
        token_url: "https://www.patreon.com/api/oauth2/token",
        userinfo_url: "https://www.patreon.com/api/oauth2/v2/identity?fields%5Buser%5D=full_name",
        name_claim: "",
        id_path: "data.id",
        name_path: "data.attributes.full_name",
        profile_url_template: "https://www.patreon.com/user?u={id}",
        icon_url: "https://c5.patreon.com/external/favicon/rebrand/pwa-192.png?v=af5597c2ef",
        portal_url: "https://www.patreon.com/portal/registration/register-clients",
    },
];

fn preset_for_id(id: &str) -> Option<&'static ConnectionProviderPreset> {
    PROVIDER_PRESETS
        .iter()
        .find(|preset| preset.id.eq_ignore_ascii_case(id))
}

const CONNECTION_PRESETS_SCRIPT: &str = r#"
(function () {
	if (window.__fluxerConnectionPresetsBound) return;
	window.__fluxerConnectionPresetsBound = true;

	function findField(form, index, name) {
		if (!form) return null;
		return form.querySelector('[name="connection_provider_' + index + '_' + name + '"]');
	}

	function setFieldValue(form, index, name, value) {
		var el = findField(form, index, name);
		if (el) el.value = value || '';
	}

	function buildCallbackUrl(root, id) {
		var cleanId = (id || '').trim();
		if (!cleanId) return '';
		var prefix = root.getAttribute('data-callback-prefix') || (window.location.origin + '/api/connections/oauth/');
		return prefix + encodeURIComponent(cleanId) + '/callback';
	}

	function setActivePill(root, activeBtn) {
		root.querySelectorAll('[data-connection-preset-btn="true"]').forEach(function (btn) {
			var active = btn === activeBtn;
			btn.setAttribute('aria-pressed', active ? 'true' : 'false');
			btn.classList.toggle('border-brand-primary', active);
			btn.classList.toggle('bg-blue-50', active);
			btn.classList.toggle('text-blue-800', active);
			btn.classList.toggle('border-neutral-300', !active);
			btn.classList.toggle('bg-white', !active);
			btn.classList.toggle('text-neutral-700', !active);
		});
	}

	function updateHelper(root, presetName, id, portalUrl, presetKind) {
		var helper = root.querySelector('[data-connection-preset-helper="true"]');
		var resetBtn = root.querySelector('[data-connection-preset-reset="true"]');
		if (!helper) return;
		var callbackUrl = buildCallbackUrl(root, id);
		if (!callbackUrl) {
			helper.classList.add('hidden');
			if (resetBtn) resetBtn.classList.add('hidden');
			return;
		}
		var status = helper.querySelector('[data-connection-preset-status="true"]');
		if (status) {
			if (presetKind === 'steam') {
				status.textContent =
					'Steam pre-filled — paste your Steam Web API Key into Client secret below, then save. Existing providers above are kept.';
			} else {
				status.textContent = presetName
					? presetName + ' pre-filled — paste Client ID and Client secret below, then save. Existing providers above are kept.'
					: 'Register this callback URL at the provider before saving. Existing providers above are kept.';
			}
		}
		var portal = helper.querySelector('[data-connection-preset-portal="true"]');
		if (portal) {
			if (portalUrl) {
				portal.setAttribute('href', portalUrl);
				portal.textContent = 'Open ' + (presetName || 'provider') + ' developer portal';
				portal.classList.remove('hidden');
			} else {
				portal.classList.add('hidden');
			}
		}
		var cbInput = helper.querySelector('[data-connection-preset-callback-input="true"]');
		if (cbInput) cbInput.value = callbackUrl;
		var copyBtn = helper.querySelector('[data-connection-preset-copy="true"]');
		if (copyBtn) copyBtn.setAttribute('data-copy-value', callbackUrl);
		helper.classList.remove('hidden');
		if (resetBtn) resetBtn.classList.remove('hidden');
	}

	document.addEventListener('click', function (event) {
		var presetBtn = event.target.closest('[data-connection-preset-btn="true"]');
		if (presetBtn && !presetBtn.disabled) {
			var root = presetBtn.closest('[data-connection-presets-root="true"]');
			if (!root) return;
			var form = root.closest('form');
			var index = root.getAttribute('data-target-index');
			if (!form || index === null) return;

			var d = presetBtn.dataset;
			var kind = d.presetKind || 'oauth2';
			setFieldValue(form, index, 'id', d.presetId);
			setFieldValue(form, index, 'name', d.presetName);
			setFieldValue(form, index, 'kind', kind);
			setFieldValue(form, index, 'scope', d.presetScope);
			setFieldValue(form, index, 'issuer', d.presetIssuer);
			setFieldValue(form, index, 'authorization_url', d.presetAuthorizationUrl);
			setFieldValue(form, index, 'token_url', d.presetTokenUrl);
			setFieldValue(form, index, 'userinfo_url', d.presetUserinfoUrl);
			setFieldValue(form, index, 'name_claim', d.presetNameClaim);
			setFieldValue(form, index, 'id_path', d.presetIdPath);
			setFieldValue(form, index, 'name_path', d.presetNamePath);
			setFieldValue(form, index, 'profile_url_template', d.presetProfileUrlTemplate);
			setFieldValue(form, index, 'icon_url', d.presetIconUrl);
			setFieldValue(form, index, 'client_id', kind === 'steam' ? 'steam' : '');
			setFieldValue(form, index, 'client_secret', '');

			var enabledBox = findField(form, index, 'enabled');
			if (enabledBox && enabledBox.type === 'checkbox') enabledBox.checked = true;

			setActivePill(root, presetBtn);
			updateHelper(root, d.presetName, d.presetId, d.presetPortalUrl, kind);

			var focusTarget = findField(form, index, kind === 'steam' ? 'client_secret' : 'client_id');
			if (focusTarget) {
				focusTarget.focus();
				focusTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
			}
			return;
		}

		var fillIconBtn = event.target.closest('[data-connection-fill-icon-btn="true"]');
		if (fillIconBtn) {
			var form = fillIconBtn.closest('form');
			var targetName = fillIconBtn.getAttribute('data-target-field');
			var iconUrl = fillIconBtn.getAttribute('data-icon-url') || '';
			if (form && targetName && iconUrl) {
				var input = form.querySelector('[name="' + targetName + '"]');
				if (input) {
					input.value = iconUrl;
					input.focus();
				}
			}
			return;
		}

		var fillAllBtn = event.target.closest('[data-connection-fill-all-icons-btn="true"]');
		if (fillAllBtn) {
			var form = fillAllBtn.closest('form');
			if (form) {
				form.querySelectorAll('[data-connection-fill-icon-btn="true"]').forEach(function (btn) {
					var targetName = btn.getAttribute('data-target-field');
					var iconUrl = btn.getAttribute('data-icon-url') || '';
					if (!targetName || !iconUrl) return;
					var input = form.querySelector('[name="' + targetName + '"]');
					if (input && !input.value.trim()) input.value = iconUrl;
				});
			}
			return;
		}

		var resetBtn = event.target.closest('[data-connection-preset-reset="true"]');
		if (resetBtn) {
			var root = resetBtn.closest('[data-connection-presets-root="true"]');
			if (!root) return;
			var form = root.closest('form');
			var index = root.getAttribute('data-target-index');
			if (!form || index === null) return;

			[
				'id', 'name', 'scope', 'issuer', 'authorization_url', 'token_url',
				'userinfo_url', 'client_id', 'client_secret', 'name_claim',
				'id_path', 'name_path', 'profile_url_template', 'icon_url'
			].forEach(function (field) {
				setFieldValue(form, index, field, '');
			});
			setFieldValue(form, index, 'kind', 'oidc');
			var enabledBox = findField(form, index, 'enabled');
			if (enabledBox && enabledBox.type === 'checkbox') enabledBox.checked = true;

			setActivePill(root, null);
			updateHelper(root, '', '', '');
			return;
		}

		var copyBtn = event.target.closest('[data-connection-preset-copy="true"]');
		if (copyBtn && window.__adminCopyToClipboard) {
			var value = copyBtn.getAttribute('data-copy-value') || '';
			if (value) window.__adminCopyToClipboard(value, copyBtn, 'Copied');
		}
	});

	document.addEventListener('input', function (event) {
		var target = event.target;
		if (!target || !target.name) return;
		var form = target.closest('form');
		if (!form) return;
		var root = form.querySelector('[data-connection-presets-root="true"]');
		if (!root) return;
		var index = root.getAttribute('data-target-index');
		if (index === null || target.name !== 'connection_provider_' + index + '_id') return;
		var activeBtn = root.querySelector('[data-connection-preset-btn="true"][aria-pressed="true"]');
		if (activeBtn && activeBtn.dataset.presetId === target.value.trim()) {
			updateHelper(root, activeBtn.dataset.presetName, target.value, activeBtn.dataset.presetPortalUrl);
		} else {
			setActivePill(root, null);
			updateHelper(root, '', target.value, '');
		}
	});
})();
"#;

fn callback_url_prefix(providers: &[ConnectionProviderResponse]) -> Option<&str> {
    const MARKER: &str = "/connections/oauth/";
    providers.iter().find_map(|provider| {
        let idx = provider.callback_url.find(MARKER)?;
        Some(&provider.callback_url[..idx + MARKER.len()])
    })
}

fn preset_picker(add_index: usize, providers: &[ConnectionProviderResponse]) -> Markup {
    let prefix = callback_url_prefix(providers).unwrap_or("");
    html! {
        div class="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4"
            data-connection-presets-root="true"
            data-target-index=(add_index)
            data-callback-prefix=(prefix) {
            div class="flex flex-wrap items-start justify-between gap-2" {
                div class="space-y-1" {
                    p class="text-xs font-semibold text-neutral-900" { "Quick presets" }
                    p class="text-xs text-neutral-500" {
                        "Click a service to pre-fill this new provider card. Already-added providers above are never modified or removed — just paste Client ID and Client secret, then save."
                    }
                }
                button type="button"
                    data-connection-preset-reset="true"
                    class="hidden inline-flex h-7 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 cursor-pointer" {
                    "Clear new card"
                }
            }
            div class="flex flex-wrap gap-2" {
                @for preset in PROVIDER_PRESETS {
                    @let already_added = providers.iter().any(|p| p.id.eq_ignore_ascii_case(preset.id));
                    @if already_added {
                        button type="button"
                            disabled
                            title="Already configured"
                            data-connection-preset-configured="true"
                            data-preset-id=(preset.id)
                            class="inline-flex items-center gap-1 rounded-lg border border-green-200 bg-green-50 px-2.5 py-1.5 text-xs font-medium text-green-700 cursor-default" {
                            span aria-hidden="true" { "✓" }
                            span { (preset.name) }
                        }
                    } @else {
                        button type="button"
                            aria-pressed="false"
                            data-connection-preset-btn="true"
                            data-preset-id=(preset.id)
                            data-preset-name=(preset.name)
                            data-preset-kind=(preset.kind)
                            data-preset-scope=(preset.scope)
                            data-preset-issuer=(preset.issuer)
                            data-preset-authorization-url=(preset.authorization_url)
                            data-preset-token-url=(preset.token_url)
                            data-preset-userinfo-url=(preset.userinfo_url)
                            data-preset-name-claim=(preset.name_claim)
                            data-preset-id-path=(preset.id_path)
                            data-preset-name-path=(preset.name_path)
                            data-preset-profile-url-template=(preset.profile_url_template)
                            data-preset-icon-url=(preset.icon_url)
                            data-preset-portal-url=(preset.portal_url)
                            class="inline-flex items-center rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:border-brand-primary hover:text-brand-primary cursor-pointer" {
                            (preset.name)
                        }
                    }
                }
            }
            div class="hidden space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3"
                data-connection-preset-helper="true" {
                div class="flex flex-wrap items-center justify-between gap-2" {
                    p class="text-xs font-medium text-blue-800" data-connection-preset-status="true" {}
                    a href="#"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-connection-preset-portal="true"
                        class="text-xs font-medium text-blue-700 underline hover:text-blue-800" {
                        "Open developer portal"
                    }
                }
                div class="flex flex-col gap-1.5" {
                    span class="text-xs font-medium text-blue-800" { "Callback / Redirect URL" }
                    div class="flex items-center gap-2" {
                        input type="url" readonly value=""
                            aria-label="Preset callback URL"
                            data-connection-preset-callback-input="true"
                            class="h-8 min-w-0 flex-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs text-neutral-800";
                        button type="button"
                            data-connection-preset-copy="true"
                            data-copy-value=""
                            class="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-blue-300 bg-white px-3 text-xs font-medium text-blue-800 transition-colors hover:border-blue-400 hover:bg-blue-100 cursor-pointer" {
                            "Copy"
                        }
                    }
                }
            }
        }
    }
}

fn secret_input(name: &str, secret_set: bool) -> Markup {
    let helper = if secret_set {
        "A secret is saved. Leave this blank to keep it."
    } else {
        "Required."
    };
    form_field_group(
        "Client secret",
        name,
        false,
        None,
        Some(helper),
        html! {
            input type="password" id=(name) name=(name) value="" class=(FORM_INPUT_CLASS)
                autocomplete="new-password";
        },
    )
}

fn helped_input(name: &str, label: &str, value: &str, placeholder: &str, helper: &str) -> Markup {
    form_field_group(
        label,
        name,
        false,
        None,
        Some(helper),
        html! {
            input type="text" id=(name) name=(name) value=(value) placeholder=(placeholder)
                class=(FORM_INPUT_CLASS);
        },
    )
}

fn provider_card(
    index: usize,
    provider: Option<&ConnectionProviderResponse>,
    header_extra: Option<Markup>,
) -> Markup {
    let field = |name: &str| connection_provider_field(index, name);
    let text = |value: Option<&String>| value.map(String::as_str).unwrap_or("").to_owned();
    let kind = provider.map(|p| p.kind.as_str()).unwrap_or("oidc");
    html! {
        div class="space-y-4 border-t border-neutral-200 pt-6 first:border-t-0 first:pt-0" {
            h3 class="text-sm font-semibold text-neutral-900" {
                @match provider {
                    Some(provider) => (provider.name),
                    None => "Add provider",
                }
            }
            @if let Some(extra) = header_extra {
                (extra)
            }
            div class="grid grid-cols-1 gap-4 sm:grid-cols-2" {
                (helped_input(
                    &field("id"),
                    "ID",
                    provider.map(|p| p.id.as_str()).unwrap_or(""),
                    "github",
                    "Lowercase letters, digits, hyphens and underscores. It is part of the callback URL.",
                ))
                (text_input(&field("name"), "Name", provider.map(|p| p.name.as_str()).unwrap_or(""), "GitHub"))
                (select_input(&field("kind"), "Kind", KIND_CHOICES, kind))
                (text_input(&field("scope"), "Scope", provider.map(|p| p.scope.as_str()).unwrap_or(""), "openid profile"))
                (helped_input(
                    &field("issuer"),
                    "Issuer URL",
                    &text(provider.and_then(|p| p.issuer.as_ref())),
                    "https://id.example.com/realms/main",
                    "OpenID Connect only. Fluxer finds the other URLs from it.",
                ))
                (helped_input(
                    &field("authorization_url"),
                    "Authorization URL",
                    &text(provider.and_then(|p| p.authorization_url.as_ref())),
                    "https://github.com/login/oauth/authorize",
                    "Required for OAuth 2.0.",
                ))
                (helped_input(
                    &field("token_url"),
                    "Token URL",
                    &text(provider.and_then(|p| p.token_url.as_ref())),
                    "https://github.com/login/oauth/access_token",
                    "Required for OAuth 2.0.",
                ))
                (helped_input(
                    &field("userinfo_url"),
                    "User URL",
                    &text(provider.and_then(|p| p.userinfo_url.as_ref())),
                    "https://api.github.com/user",
                    "Required for OAuth 2.0. It returns the signed-in account as JSON.",
                ))
                (text_input(&field("client_id"), "Client ID", provider.map(|p| p.client_id.as_str()).unwrap_or(""), ""))
                (secret_input(&field("client_secret"), provider.is_some_and(|p| p.client_secret_set)))
                (helped_input(
                    &field("name_claim"),
                    "Name claim",
                    &text(provider.and_then(|p| p.name_claim.as_ref())),
                    "preferred_username",
                    "OpenID Connect only. Empty uses preferred_username, then name.",
                ))
                (helped_input(
                    &field("id_path"),
                    "Account ID path",
                    &text(provider.and_then(|p| p.id_path.as_ref())),
                    "id",
                    "OAuth 2.0 only. Dot path in the user JSON, for example data.0.id.",
                ))
                (helped_input(
                    &field("name_path"),
                    "Account name path",
                    &text(provider.and_then(|p| p.name_path.as_ref())),
                    "login",
                    "OAuth 2.0 only. Empty shows the account ID.",
                ))
                (helped_input(
                    &field("profile_url_template"),
                    "Profile link",
                    &text(provider.and_then(|p| p.profile_url_template.as_ref())),
                    "https://github.com/{name}",
                    "Optional. {id} and {name} are replaced with the account's ID and name.",
                ))
                @let icon_field = field("icon_url");
                @let current_icon = text(provider.and_then(|p| p.icon_url.as_ref()));
                @let suggested_icon = provider
                    .filter(|p| p.icon_url.as_deref().unwrap_or("").trim().is_empty())
                    .and_then(|p| preset_for_id(&p.id))
                    .map(|preset| preset.icon_url);
                (form_field_group(
                    "Icon URL",
                    &icon_field,
                    false,
                    None,
                    Some("Optional. People load it through the media proxy."),
                    html! {
                        div class="flex items-center gap-2" {
                            input type="text" id=(icon_field) name=(icon_field) value=(current_icon)
                                placeholder="https://example.com/icon.png"
                                class=(FORM_INPUT_CLASS);
                            @if let Some(icon_url) = suggested_icon {
                                button type="button"
                                    data-connection-fill-icon-btn="true"
                                    data-target-field=(icon_field)
                                    data-icon-url=(icon_url)
                                    class="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-neutral-50 px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-brand-primary hover:text-brand-primary cursor-pointer" {
                                    "Fill official icon"
                                }
                            }
                        }
                    },
                ))
            }
            @if let Some(provider) = provider {
                div class="flex flex-col gap-2" {
                    span class="text-sm font-medium text-neutral-700" { "Callback URL" }
                    div class="flex items-center gap-2" {
                        input type="url" readonly value=(provider.callback_url)
                            aria-label="Callback URL"
                            class="h-8 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-800";
                        (compact_copy_button(&provider.callback_url, "Copy"))
                    }
                    p class="text-xs text-neutral-500" { "Register this URL as the redirect URL at the provider." }
                }
            } @else {
                p class="text-xs text-neutral-500" { "The callback URL to register at the provider shows here after you save." }
            }
            (Checkbox {
                name: &field("enabled"),
                value: "true",
                label: "People can connect this provider",
                checked: provider.is_none_or(|p| p.enabled),
                enabled: true,
            }.render())
            @if provider.is_some() {
                (Checkbox {
                    name: &field("remove"),
                    value: "true",
                    label: "Remove this provider",
                    checked: false,
                    enabled: true,
                }.render())
            }
        }
    }
}

pub(super) fn connection_providers_section(
    base: &str,
    config_form: ConfigForm<'_>,
    providers: &[ConnectionProviderResponse],
) -> Markup {
    let card_count = providers.len() + 1;
    let missing_official_icons = providers
        .iter()
        .filter(|p| {
            p.icon_url.as_deref().unwrap_or("").trim().is_empty() && preset_for_id(&p.id).is_some()
        })
        .count();
    section_card_with_description(
        "Profile connections",
        "Let people link accounts from your own OAuth 2.0 or OpenID Connect providers to their profiles. Leave the new provider's ID empty to add nothing.",
        html! {
            form method="post" action={(base) "/instance-config?action=update_connection_providers"} {
                (config_form.fields())
                input type="hidden" name=(CONNECTION_PROVIDER_COUNT_FIELD) value=(card_count);
                div class="space-y-8" {
                    @if missing_official_icons > 0 {
                        div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3" {
                            p class="text-xs text-blue-800" {
                                "Some configured providers do not have an icon URL yet. Existing settings and secrets are kept untouched."
                            }
                            button type="button"
                                data-connection-fill-all-icons-btn="true"
                                class="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-blue-300 bg-white px-3 text-xs font-medium text-blue-800 transition-colors hover:border-blue-400 hover:bg-blue-100 cursor-pointer" {
                                "Fill missing official icons"
                            }
                        }
                    }
                    @for (index, provider) in providers.iter().enumerate() {
                        (provider_card(index, Some(provider), None))
                    }
                    (provider_card(
                        providers.len(),
                        None,
                        Some(preset_picker(providers.len(), providers)),
                    ))
                    (form_actions(html! {
                        (submit_button("Save profile connections"))
                    }))
                }
            }
            script defer { (PreEscaped(CONNECTION_PRESETS_SCRIPT)) }
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_provider(id: &str, name: &str) -> ConnectionProviderResponse {
        ConnectionProviderResponse {
            id: id.to_owned(),
            name: name.to_owned(),
            enabled: true,
            kind: "oauth2".to_owned(),
            issuer: None,
            authorization_url: Some("https://accounts.spotify.com/authorize".to_owned()),
            token_url: Some("https://accounts.spotify.com/api/token".to_owned()),
            userinfo_url: Some("https://api.spotify.com/v1/me".to_owned()),
            client_id: "existing-client-id".to_owned(),
            scope: "user-read-private".to_owned(),
            name_claim: None,
            id_path: Some("id".to_owned()),
            name_path: Some("display_name".to_owned()),
            profile_url_template: Some("https://open.spotify.com/user/{id}".to_owned()),
            icon_url: None,
            client_secret_set: true,
            callback_url: format!("https://fluxer.kayzi.fr/api/connections/oauth/{id}/callback"),
        }
    }

    #[test]
    fn preset_picker_targets_only_add_card_and_marks_existing_providers_disabled() {
        let existing = vec![sample_provider("spotify", "Spotify")];
        let html = connection_providers_section(
            "/admin",
            ConfigForm {
                csrf_token: "csrf-token",
                loaded: "{}",
            },
            &existing,
        )
        .into_string();

        // Existing provider remains at index 0 with its saved values intact.
        assert!(html.contains(r#"name="connection_provider_0_id" value="spotify""#));
        assert!(
            html.contains(r#"name="connection_provider_0_client_id" value="existing-client-id""#)
        );
        // Existing provider missing an icon gets 1-click official icon helpers.
        assert!(html.contains(r#"data-connection-fill-all-icons-btn="true""#));
        assert!(html.contains(
            r#"data-connection-fill-icon-btn="true" data-target-field="connection_provider_0_icon_url""#
        ));
        assert!(html.contains(
            r#"data-icon-url="https://open.spotifycdn.com/cdn/images/icons/Spotify_128.45316d66.png""#
        ));
        // Hidden card count includes both existing and new cards.
        assert!(html.contains(r#"name="connection_provider_count" value="2""#));
        // Presets root targets index 1 (the empty Add provider card) and derives callback prefix.
        assert!(html.contains(r#"data-target-index="1""#));
        assert!(
            html.contains(
                r#"data-callback-prefix="https://fluxer.kayzi.fr/api/connections/oauth/""#
            )
        );
        // Spotify is already configured -> rendered as disabled/configured badge, not clickable preset.
        assert!(
            html.contains(r#"data-connection-preset-configured="true" data-preset-id="spotify""#)
        );
        assert!(!html.contains(r#"data-connection-preset-btn="true" data-preset-id="spotify""#));
        // Unconfigured providers remain clickable preset buttons with full metadata including icon_url.
        assert!(html.contains(r#"data-connection-preset-btn="true" data-preset-id="twitch""#));
        assert!(html.contains(r#"data-preset-userinfo-url="https://api.twitch.tv/helix/users""#));
        assert!(html.contains(r#"data-preset-id-path="data.0.id""#));
        assert!(
            html.contains(r#"data-preset-icon-url="https://www.twitch.tv/apple-touch-icon.png""#)
        );
        assert!(html.contains(r#"data-connection-preset-btn="true" data-preset-id="gitlab""#));
        assert!(html.contains(r#"data-preset-issuer="https://gitlab.com""#));
    }

    #[test]
    fn existing_provider_with_icon_hides_missing_icon_helper() {
        let mut provider = sample_provider("spotify", "Spotify");
        provider.icon_url = Some(
            "https://open.spotifycdn.com/cdn/images/icons/Spotify_128.45316d66.png".to_owned(),
        );
        let html = connection_providers_section(
            "/admin",
            ConfigForm {
                csrf_token: "csrf-token",
                loaded: "{}",
            },
            &[provider],
        )
        .into_string();

        assert!(!html.contains("Fill missing official icons"));
        assert!(!html.contains("Fill official icon"));
    }

    #[test]
    fn callback_url_prefix_extracts_base_or_none_when_empty() {
        assert_eq!(callback_url_prefix(&[]), None);
        let providers = vec![sample_provider("spotify", "Spotify")];
        assert_eq!(
            callback_url_prefix(&providers),
            Some("https://fluxer.kayzi.fr/api/connections/oauth/")
        );
    }

    #[test]
    fn all_presets_have_unique_ids_and_valid_endpoints() {
        assert_eq!(PROVIDER_PRESETS.len(), 13);
        let mut ids = std::collections::HashSet::new();
        for preset in PROVIDER_PRESETS {
            assert!(ids.insert(preset.id), "duplicate preset id: {}", preset.id);
            assert!(preset.portal_url.starts_with("https://"));
            assert!(
                preset.icon_url.starts_with("https://"),
                "preset {} missing https icon_url",
                preset.id
            );
            if preset.kind == "oidc" {
                assert!(preset.issuer.starts_with("https://"));
                assert!(preset.scope.split_whitespace().any(|s| s == "openid"));
            } else if preset.kind == "steam" {
                assert!(preset.token_url.is_empty());
            } else {
                assert_eq!(preset.kind, "oauth2");
                assert!(preset.authorization_url.starts_with("https://"));
                assert!(preset.token_url.starts_with("https://"));
                assert!(preset.userinfo_url.starts_with("https://"));
                assert!(!preset.id_path.is_empty());
            }
        }
    }
}
