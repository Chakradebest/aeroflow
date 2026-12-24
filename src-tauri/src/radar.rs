//! Asks adsb.lol where aircraft are. It goes through here because the service doesn't let
//! web pages ask directly. No key is needed, and nothing about the user is sent along.

use serde::Serialize;

const SERVER: &str = "https://api.adsb.lol";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    /// As the service wrote it. src/radar/adsblol.ts reads it.
    body: String,
    /// Requests left today, if the service says so.
    left: Option<u32>,
}

fn server() -> String {
    crate::test_folder()
        .and_then(|_| std::env::var("AEROFLOW_TEST_RADAR").ok())
        .unwrap_or_else(|| SERVER.into())
}

async fn ask(request: reqwest::RequestBuilder) -> Result<Answer, String> {
    let got = request.send().await.map_err(|error| {
        log::warn!("the radar service didn't answer: {error}");
        "The radar service can't be reached. Check your connection.".to_string()
    })?;
    let left = got
        .headers()
        .get("x-ratelimit-remaining")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse().ok());
    match got.status().as_u16() {
        200..=299 => {}
        429 => {
            return Err("Today's requests are used up. The radar service allows 500 a day.".into());
        }
        status => {
            return Err(format!(
                "The radar service answered with an error ({status})."
            ));
        }
    }
    let body = got.text().await.map_err(|error| error.to_string())?;
    Ok(Answer { body, left })
}

/// `radius` in nautical miles. The service allows 250 at most.
#[tauri::command]
pub async fn radar_around(lat: f64, lon: f64, radius: u32) -> Result<Answer, String> {
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return Err("That place isn't on Earth.".into());
    }
    let url = format!(
        "{}/v2/point/{lat:.3}/{lon:.3}/{}",
        server(),
        radius.clamp(5, 250)
    );
    ask(crate::keys::client().get(url)).await
}

/// Looks for one aircraft anywhere, by callsign or registration.
#[tauri::command]
pub async fn radar_find(kind: String, text: String) -> Result<Answer, String> {
    let fine = (2..=10).contains(&text.len())
        && text.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    if !fine || !matches!(kind.as_str(), "callsign" | "reg") {
        return Err("Type a callsign like KLM1023, or a registration like PH-BHA.".into());
    }
    let url = format!("{}/v2/{kind}/{}", server(), text.to_uppercase());
    ask(crate::keys::client().get(url)).await
}

/// Which way a flight usually goes, as far as volunteers have written it down.
#[tauri::command]
pub async fn radar_route(callsign: String, lat: f64, lon: f64) -> Result<Answer, String> {
    if callsign.len() > 10 || !callsign.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("That isn't a callsign.".into());
    }
    let order = serde_json::json!({ "planes": [{ "callsign": callsign, "lat": lat, "lng": lon }] });
    let request = crate::keys::client()
        .post(format!("{}/api/0/routeset", server()))
        .header("content-type", "application/json")
        .body(order.to_string());
    ask(request).await
}
