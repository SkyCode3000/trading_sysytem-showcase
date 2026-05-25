use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct TelegramSettings {
    #[serde(default)]
    pub bot_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelegramSettingsResponse {
    pub bot_token: Option<String>,
    pub personal_bot_configured: bool,
    pub default_bot_available: bool,
    pub delivery_available: bool,
}

impl TelegramSettingsResponse {
    pub fn from_settings(settings: TelegramSettings, default_bot_available: bool) -> Self {
        let personal_bot_configured = settings
            .bot_token
            .as_ref()
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false);
        Self {
            bot_token: redact_secret(settings.bot_token.as_deref()),
            personal_bot_configured,
            default_bot_available,
            delivery_available: personal_bot_configured || default_bot_available,
        }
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
    }
}

pub fn merge_telegram_settings(settings: &Value, telegram: &TelegramSettings) -> Value {
    let mut root = settings.as_object().cloned().unwrap_or_else(Map::new);
    root.insert(
        "telegram".to_string(),
        json!({
            "bot_token": telegram.bot_token,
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
}
