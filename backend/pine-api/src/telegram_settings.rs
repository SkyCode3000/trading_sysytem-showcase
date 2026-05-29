use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct TelegramSettings {
    #[serde(default)]
    pub bot_token: Option<String>,
    #[serde(default)]
    pub bot_mode: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelegramSettingsResponse {
    pub bot_token: Option<String>,
    pub bot_mode: String,
    pub effective_bot_source: String,
    pub personal_bot_configured: bool,
    pub default_bot_available: bool,
    pub delivery_available: bool,
}

impl TelegramSettingsResponse {
    pub fn from_settings(settings: TelegramSettings, default_bot_available: bool) -> Self {
        let bot_mode = normalize_bot_mode(settings.bot_mode.as_deref());
        let personal_bot_configured = settings
            .bot_token
            .as_ref()
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false);
        let effective_bot_source = effective_bot_source(
            bot_mode.as_str(),
            personal_bot_configured,
            default_bot_available,
        );
        Self {
            bot_token: redact_secret(settings.bot_token.as_deref()),
            bot_mode,
            effective_bot_source: effective_bot_source.to_string(),
            personal_bot_configured,
            default_bot_available,
            delivery_available: effective_bot_source != "not_configured",
        }
    }
}

pub fn normalize_bot_mode(value: Option<&str>) -> String {
    match value.map(str::trim).filter(|value| !value.is_empty()) {
        Some("personal_bot") => "personal_bot".to_string(),
        Some("workspace_default") => "workspace_default".to_string(),
        _ => "auto".to_string(),
    }
}

pub fn effective_bot_source(
    bot_mode: &str,
    personal_bot_configured: bool,
    default_bot_available: bool,
) -> &'static str {
    match bot_mode {
        "workspace_default" if default_bot_available => "workspace_default",
        "workspace_default" => "not_configured",
        "personal_bot" if personal_bot_configured => "personal_bot",
        "personal_bot" => "not_configured",
        _ if personal_bot_configured => "personal_bot",
        _ if default_bot_available => "workspace_default",
        _ => "not_configured",
    }
}

pub fn redact_secret(value: Option<&str>) -> Option<String> {
    let value = value?.trim();
    if value.is_empty() {
        return None;
    }
    let suffix = value
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect::<String>();
    Some(format!("***{suffix}"))
}

fn trimmed_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

pub fn parse_telegram_settings(settings: &Value) -> TelegramSettings {
    let root = settings.as_object();
    let telegram = root
        .and_then(|value| value.get("telegram"))
        .and_then(Value::as_object);

    TelegramSettings {
        bot_token: trimmed_string(telegram.and_then(|value| value.get("bot_token"))),
        bot_mode: telegram
            .and_then(|value| value.get("bot_mode"))
            .and_then(Value::as_str)
            .map(|value| normalize_bot_mode(Some(value))),
    }
}

pub fn merge_telegram_settings(settings: &Value, telegram: &TelegramSettings) -> Value {
    let mut root = settings.as_object().cloned().unwrap_or_else(Map::new);
    root.insert(
        "telegram".to_string(),
        json!({
            "bot_token": telegram.bot_token,
            "bot_mode": normalize_bot_mode(telegram.bot_mode.as_deref()),
        }),
    );
    Value::Object(root)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redact_secret_hides_token_body() {
        assert_eq!(
            redact_secret(Some("123456:abcdef")),
            Some("***cdef".to_string())
        );
    }

    #[test]
    fn redact_secret_ignores_empty_values() {
        assert_eq!(redact_secret(Some("   ")), None);
        assert_eq!(redact_secret(None), None);
    }

    #[test]
    fn effective_bot_source_respects_explicit_mode() {
        assert_eq!(
            effective_bot_source("workspace_default", true, true),
            "workspace_default"
        );
        assert_eq!(
            effective_bot_source("personal_bot", true, true),
            "personal_bot"
        );
        assert_eq!(
            effective_bot_source("workspace_default", true, false),
            "not_configured"
        );
        assert_eq!(
            effective_bot_source("personal_bot", false, true),
            "not_configured"
        );
        assert_eq!(effective_bot_source("auto", true, true), "personal_bot");
        assert_eq!(
            effective_bot_source("auto", false, true),
            "workspace_default"
        );
    }

    #[test]
    fn response_redacts_token_and_reports_effective_workspace_bot() {
        let response = TelegramSettingsResponse::from_settings(
            TelegramSettings {
                bot_token: Some("123456:abcdef".to_string()),
                bot_mode: Some("workspace_default".to_string()),
            },
            true,
        );

        assert_eq!(response.bot_token.as_deref(), Some("***cdef"));
        assert_eq!(response.bot_mode, "workspace_default");
        assert_eq!(response.effective_bot_source, "workspace_default");
        assert!(response.personal_bot_configured);
        assert!(response.default_bot_available);
        assert!(response.delivery_available);
    }

    #[test]
    fn merge_telegram_settings_persists_normalized_mode() {
        let merged = merge_telegram_settings(
            &json!({"other": true}),
            &TelegramSettings {
                bot_token: Some("token".to_string()),
                bot_mode: Some("bad-mode".to_string()),
            },
        );

        assert_eq!(merged["other"], json!(true));
        assert_eq!(merged["telegram"]["bot_token"], json!("token"));
        assert_eq!(merged["telegram"]["bot_mode"], json!("auto"));
    }
}
