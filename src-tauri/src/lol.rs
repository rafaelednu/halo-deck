use serde_json::Value;
use std::sync::OnceLock;
use std::time::Duration;

const RIOT_ROOT_CA_PEM: &[u8] = include_bytes!("riotgames.pem");
const DEFAULT_LIVE_CLIENT_URL: &str = "https://127.0.0.1:2999/liveclientdata/allgamedata";

static RIOT_HTTP_CLIENT: OnceLock<Result<reqwest::Client, String>> = OnceLock::new();

fn get_riot_client() -> Result<&'static reqwest::Client, String> {
    let init = RIOT_HTTP_CLIENT.get_or_init(|| {
        let cert = reqwest::Certificate::from_pem(RIOT_ROOT_CA_PEM)
            .map_err(|e| format!("Error cargando certificado raíz de Riot: {e}"))?;
        reqwest::Client::builder()
            .add_root_certificate(cert)
            .timeout(Duration::from_secs(4))
            .build()
            .map_err(|e| format!("Error inicializando cliente TLS para Riot Live Client: {e}"))
    });
    match init {
        Ok(client) => Ok(client),
        Err(err) => Err(err.clone()),
    }
}

fn validate_live_client_url(raw: Option<String>) -> Result<String, String> {
    let url_str = raw
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_LIVE_CLIENT_URL);

    let parsed = reqwest::Url::parse(url_str)
        .map_err(|e| format!("URL de Live Client Data API inválida: {e}"))?;

    if parsed.scheme() != "https" {
        return Err("La Live Client Data API de Riot requiere HTTPS.".to_string());
    }
    let host = parsed.host_str().unwrap_or("");
    if host != "127.0.0.1" && host != "localhost" {
        return Err(
            "Por seguridad, lol_live_game_data solo permite conexiones locales a 127.0.0.1 o localhost."
                .to_string(),
        );
    }
    if parsed.port_or_known_default() != Some(2999) {
        return Err("La Live Client Data API de Riot debe usar el puerto 2999.".to_string());
    }
    Ok(parsed.to_string())
}

#[tauri::command]
pub async fn lol_live_game_data(endpoint: Option<String>) -> Result<Value, String> {
    let url = validate_live_client_url(endpoint)?;
    let client = get_riot_client()?;

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Sin respuesta de Riot Live Client API: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Riot Live Client API devolvió HTTP {}", resp.status().as_u16()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("JSON inválido desde Riot Live Client API: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn riot_root_ca_and_url_validation_work() {
        assert!(get_riot_client().is_ok());
        assert!(validate_live_client_url(None).is_ok());
        assert!(validate_live_client_url(Some("https://localhost:2999/liveclientdata/allgamedata".into())).is_ok());
        assert!(validate_live_client_url(Some("https://example.com:2999/liveclientdata/allgamedata".into())).is_err());
        assert!(validate_live_client_url(Some("http://127.0.0.1:2999/liveclientdata/allgamedata".into())).is_err());
    }
}
