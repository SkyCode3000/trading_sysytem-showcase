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
            bot_token: settings.bot_token,
            personal_bot_configured,
            default_bot_available,
            delivery_available: personal_bot_configured || default_bot_available,
        }
    }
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
