//! The user's own keys for map services, and the only code that uses them.
//!
//! A key goes from the settings screen to Windows Credential Manager and never comes back.
//! The interface asks `http://google.localhost/...` or `http://ion.localhost/...`; the key is
//! added here. Keys are never logged, and neither are addresses that contain one.

use std::{collections::HashMap, sync::OnceLock, time::Duration};

use serde::Deserialize;
use tauri::http::{Request, Response, StatusCode, header};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Owner {
    Google,
    Cesium,
}

impl Owner {
    fn name(self) -> &'static str {
        match self {
            Owner::Google => "google",
            Owner::Cesium => "cesium",
        }
    }

    fn entry(self) -> Result<keyring::Entry, String> {
        // Tests must never see or change real keys.
        let service = if crate::test_folder().is_some() {
            "AeroFlow test"
        } else {
            "AeroFlow"
        };
        keyring::Entry::new(service, self.name()).map_err(|error| error.to_string())
    }

    fn key(self) -> Option<String> {
        self.entry().ok()?.get_password().ok()
    }

    /// The service that the key is for. Development builds can stand in for it in tests.
    fn server(self) -> String {
        let real = match self {
            Owner::Google => "https://tile.googleapis.com",
            Owner::Cesium => "https://api.cesium.com",
        };
        crate::test_folder()
            .and_then(|_| std::env::var("AEROFLOW_TEST_MAPS").ok())
            .unwrap_or_else(|| real.into())
    }

    /// Only what the photo cities need, whatever the interface asks for.
    fn allows(self, path: &str) -> bool {
        let clean = !path.contains("..") && !path.contains("//") && !path.contains('%');
        clean
            && match self {
                Owner::Google => path.starts_with("/v1/3dtiles/"),
                Owner::Cesium => path
                    .strip_prefix("/v1/assets/")
                    .and_then(|rest| rest.strip_suffix("/endpoint"))
                    .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())),
            }
    }
}

fn check(key: &str) -> Result<(), String> {
    if key.len() <= 2000 && key.bytes().all(|b| b.is_ascii_graphic()) {
        Ok(())
    } else {
        Err("That doesn't look like a key. Copy it again, without spaces.".into())
    }
}

fn known() -> HashMap<&'static str, bool> {
    [Owner::Google, Owner::Cesium]
        .map(|owner| (owner.name(), owner.key().is_some()))
        .into()
}

/// Which keys there are. Not what they are.
#[tauri::command]
pub fn keys() -> HashMap<&'static str, bool> {
    known()
}

/// An empty key removes the one that was there.
#[tauri::command]
pub fn key_set(owner: Owner, key: String) -> Result<HashMap<&'static str, bool>, String> {
    let entry = owner.entry()?;
    let done = if key.is_empty() {
        match entry.delete_credential() {
            Err(keyring::Error::NoEntry) => Ok(()),
            other => other,
        }
    } else {
        check(&key)?;
        entry.set_password(&key)
    };
    done.map_err(|error| format!("Windows couldn't change the stored key: {error}"))?;
    Ok(known())
}

pub fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            // A redirect could carry the key somewhere else.
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("AeroFlow")
            .build()
            .unwrap_or_default()
    })
}

/// The query without anything that the interface may have put in the key's place.
fn query_without_key(query: &str) -> String {
    query
        .split('&')
        .filter(|part| {
            let name = part.split('=').next().unwrap_or_default();
            !part.is_empty() && name != "key" && name != "access_token"
        })
        .collect::<Vec<_>>()
        .join("&")
}

fn plain(status: StatusCode, text: &str) -> Response<Vec<u8>> {
    answer(status, "text/plain", None, text.as_bytes().to_vec())
}

fn answer(status: StatusCode, kind: &str, cache: Option<&str>, body: Vec<u8>) -> Response<Vec<u8>> {
    let mut made = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, kind)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*");
    if let Some(cache) = cache {
        made = made.header(header::CACHE_CONTROL, cache);
    }
    made.body(body).unwrap_or_default()
}

/// Passes a request on, with the key.
pub async fn pass_on(owner: Owner, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = request.uri().path();
    if request.method() != "GET" || !owner.allows(path) {
        return plain(StatusCode::FORBIDDEN, "Not something AeroFlow asks for.");
    }
    let Some(key) = owner.key() else {
        return plain(StatusCode::UNAUTHORIZED, "There is no key.");
    };
    let query = query_without_key(request.uri().query().unwrap_or_default());
    let url = format!("{}{path}?{query}", owner.server());
    let asked = match owner {
        Owner::Google => client().get(url).query(&[("key", key.as_str())]),
        Owner::Cesium => client().get(url).bearer_auth(&key),
    };
    let got = match asked.send().await {
        Ok(got) => got,
        Err(error) => {
            log::warn!("{} didn't answer: {}", owner.name(), error.without_url());
            return plain(StatusCode::BAD_GATEWAY, "The map service didn't answer.");
        }
    };
    let status = got.status();
    if !status.is_success() {
        log::warn!("{} answered {status}", owner.name());
    }
    let text = |name| {
        got.headers()
            .get(name)
            .and_then(|value: &header::HeaderValue| value.to_str().ok())
            .map(str::to_owned)
    };
    let kind = text(header::CONTENT_TYPE).unwrap_or_else(|| "application/octet-stream".into());
    let cache = text(header::CACHE_CONTROL);
    match got.bytes().await {
        Ok(body) => answer(status, &kind, cache.as_deref(), body.to_vec()),
        Err(_) => plain(StatusCode::BAD_GATEWAY, "The map service stopped halfway."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_photo_cities_are_passed_on() {
        assert!(Owner::Google.allows("/v1/3dtiles/root.json"));
        assert!(Owner::Google.allows("/v1/3dtiles/datasets/CgA/files/a.glb"));
        assert!(!Owner::Google.allows("/v1/createSession"));
        assert!(!Owner::Google.allows("/v1/3dtiles/../createSession"));
        assert!(!Owner::Google.allows("/v1/3dtiles/%2e%2e/createSession"));
        assert!(Owner::Cesium.allows("/v1/assets/2275207/endpoint"));
        assert!(!Owner::Cesium.allows("/v1/assets/2275207"));
        assert!(!Owner::Cesium.allows("/v1/assets//endpoint"));
        assert!(!Owner::Cesium.allows("/v2/tokens"));
    }

    #[test]
    fn the_interface_cannot_choose_the_key() {
        assert_eq!(query_without_key("session=a&key=mine&x=1"), "session=a&x=1");
        assert_eq!(query_without_key("access_token=kept"), "");
        assert_eq!(query_without_key(""), "");
    }

    #[test]
    fn keys_are_checked() {
        assert!(check("AIzaSy-abc_123").is_ok());
        assert!(check("two words").is_err());
        assert!(check("line\nbreak").is_err());
    }
}
