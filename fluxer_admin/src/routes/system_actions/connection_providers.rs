// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::{
    api::types::{
        ConnectionProviderUpdateRequest, InstanceConfigUpdateRequest,
        InstanceIntegrationsUpdateRequest,
    },
    templates::pages::instance_config::{
        CONNECTION_PROVIDER_COUNT_FIELD, connection_provider_field,
    },
    utils::forms::MultiValueForm,
};

const MAX_PROVIDER_CARDS: usize = 21;

fn build_provider(form: &MultiValueForm, index: usize) -> Option<ConnectionProviderUpdateRequest> {
    let field = |name: &str| form.clean(&connection_provider_field(index, name));
    if form.bool_value(&connection_provider_field(index, "remove")) {
        return None;
    }
    let id = field("id")?;
    let kind = field("kind").unwrap_or_else(|| "oidc".to_owned());
    let oidc = kind == "oidc";
    let steam = kind == "steam";
    Some(ConnectionProviderUpdateRequest {
        name: field("name").unwrap_or_else(|| id.clone()),
        id,
        enabled: form.bool_value(&connection_provider_field(index, "enabled")),
        issuer: if oidc { field("issuer") } else { None },
        authorization_url: field("authorization_url"),
        token_url: if steam { None } else { field("token_url") },
        userinfo_url: field("userinfo_url"),
        client_id: field("client_id").unwrap_or_else(|| {
            if steam {
                "steam".to_owned()
            } else {
                String::new()
            }
        }),
        client_secret: field("client_secret"),
        scope: field("scope").unwrap_or_else(|| {
            if oidc {
                "openid profile".to_owned()
            } else if steam {
                "openid".to_owned()
            } else {
                String::new()
            }
        }),
        name_claim: if oidc { field("name_claim") } else { None },
        id_path: if oidc || steam {
            None
        } else {
            field("id_path")
        },
        name_path: if oidc || steam {
            None
        } else {
            field("name_path")
        },
        profile_url_template: field("profile_url_template"),
        icon_url: field("icon_url"),
        kind,
    })
}

pub(super) fn build_connection_providers_update(
    form: &MultiValueForm,
) -> InstanceConfigUpdateRequest {
    let count = form
        .parse_value::<usize>(CONNECTION_PROVIDER_COUNT_FIELD)
        .ok()
        .flatten()
        .map(|count| count.min(MAX_PROVIDER_CARDS));
    let providers = count.map(|count| {
        (0..count)
            .filter_map(|index| build_provider(form, index))
            .collect()
    });
    InstanceConfigUpdateRequest {
        integrations: Some(InstanceIntegrationsUpdateRequest {
            connection_providers: providers,
            ..Default::default()
        }),
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adding_new_provider_preserves_existing_providers_and_omits_blank_secret() {
        let body = [
            "connection_provider_count=2",
            // Existing provider at index 0 (secret left blank to preserve stored secret).
            "connection_provider_0_id=spotify",
            "connection_provider_0_name=Spotify",
            "connection_provider_0_kind=oauth2",
            "connection_provider_0_scope=user-read-private",
            "connection_provider_0_authorization_url=https%3A%2F%2Faccounts.spotify.com%2Fauthorize",
            "connection_provider_0_token_url=https%3A%2F%2Faccounts.spotify.com%2Fapi%2Ftoken",
            "connection_provider_0_userinfo_url=https%3A%2F%2Fapi.spotify.com%2Fv1%2Fme",
            "connection_provider_0_client_id=existing-spotify-id",
            "connection_provider_0_client_secret=",
            "connection_provider_0_id_path=id",
            "connection_provider_0_name_path=display_name",
            "connection_provider_0_enabled=true",
            // Newly pre-filled provider at index 1.
            "connection_provider_1_id=twitch",
            "connection_provider_1_name=Twitch",
            "connection_provider_1_kind=oauth2",
            "connection_provider_1_scope=user%3Aread%3Aemail",
            "connection_provider_1_authorization_url=https%3A%2F%2Fid.twitch.tv%2Foauth2%2Fauthorize",
            "connection_provider_1_token_url=https%3A%2F%2Fid.twitch.tv%2Foauth2%2Ftoken",
            "connection_provider_1_userinfo_url=https%3A%2F%2Fapi.twitch.tv%2Fhelix%2Fusers",
            "connection_provider_1_client_id=new-twitch-id",
            "connection_provider_1_client_secret=new-twitch-secret",
            "connection_provider_1_id_path=data.0.id",
            "connection_provider_1_name_path=data.0.login",
            "connection_provider_1_enabled=true",
        ]
        .join("&");
        let form = MultiValueForm::parse(body.as_bytes());

        let update = build_connection_providers_update(&form);
        let providers = update
            .integrations
            .expect("integrations update")
            .connection_providers
            .expect("connection_providers list");

        assert_eq!(providers.len(), 2);
        assert_eq!(providers[0].id, "spotify");
        assert_eq!(providers[0].client_id, "existing-spotify-id");
        assert_eq!(providers[0].client_secret, None);
        assert!(providers[0].enabled);

        assert_eq!(providers[1].id, "twitch");
        assert_eq!(providers[1].client_id, "new-twitch-id");
        assert_eq!(
            providers[1].client_secret.as_deref(),
            Some("new-twitch-secret")
        );
        assert_eq!(providers[1].id_path.as_deref(), Some("data.0.id"));
        assert_eq!(providers[1].name_path.as_deref(), Some("data.0.login"));
        assert!(providers[1].enabled);
    }

    #[test]
    fn steam_provider_applies_steam_defaults_and_clears_oauth2_fields() {
        let body = [
            "connection_provider_count=1",
            "connection_provider_0_id=steam",
            "connection_provider_0_name=Steam",
            "connection_provider_0_kind=steam",
            "connection_provider_0_authorization_url=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Flogin",
            "connection_provider_0_token_url=https%3A%2F%2Fignored.example%2Ftoken",
            "connection_provider_0_userinfo_url=https%3A%2F%2Fapi.steampowered.com%2FISteamUser%2FGetPlayerSummaries%2Fv2%2F",
            "connection_provider_0_client_id=",
            "connection_provider_0_client_secret=steam-web-api-key",
            "connection_provider_0_scope=",
            "connection_provider_0_id_path=ignored",
            "connection_provider_0_name_path=ignored",
            "connection_provider_0_profile_url_template=https%3A%2F%2Fsteamcommunity.com%2Fprofiles%2F%7Bid%7D",
            "connection_provider_0_enabled=true",
        ]
        .join("&");
        let form = MultiValueForm::parse(body.as_bytes());

        let update = build_connection_providers_update(&form);
        let providers = update
            .integrations
            .expect("integrations update")
            .connection_providers
            .expect("connection_providers list");

        assert_eq!(providers.len(), 1);
        assert_eq!(providers[0].id, "steam");
        assert_eq!(providers[0].kind, "steam");
        assert_eq!(providers[0].client_id, "steam");
        assert_eq!(providers[0].scope, "openid");
        assert_eq!(
            providers[0].client_secret.as_deref(),
            Some("steam-web-api-key")
        );
        assert_eq!(providers[0].issuer, None);
        assert_eq!(providers[0].token_url, None);
        assert_eq!(providers[0].id_path, None);
        assert_eq!(providers[0].name_path, None);
        assert!(providers[0].enabled);
    }
}
