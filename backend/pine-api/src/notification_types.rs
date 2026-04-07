use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserNotification {
    pub id: String,
    pub category: String,
    pub severity: String,
    pub title: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_id: Option<String>,
    #[serde(default)]
    pub payload: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub read_at: Option<i64>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationPreferences {
    pub in_app_enabled: bool,
    pub telegram_enabled: bool,
    pub telegram_chat_id: Option<String>,
    pub strategy_compile_enabled: bool,
    pub optimizer_enabled: bool,
    pub bot_status_enabled: bool,
}

impl Default for NotificationPreferences {
    fn default() -> Self {
        Self {
            in_app_enabled: true,
            telegram_enabled: false,
            telegram_chat_id: None,
            strategy_compile_enabled: true,
            optimizer_enabled: true,
            bot_status_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationSettingsResponse {
    pub in_app_enabled: bool,
    pub telegram_enabled: bool,
    pub telegram_chat_id: Option<String>,
    pub telegram_available: bool,
    pub strategy_compile_enabled: bool,
    pub optimizer_enabled: bool,
    pub bot_status_enabled: bool,
}

impl NotificationSettingsResponse {
    pub fn from_preferences(
        preferences: NotificationPreferences,
        telegram_available: bool,
    ) -> Self {
        Self {
            in_app_enabled: preferences.in_app_enabled,
            telegram_enabled: preferences.telegram_enabled,
            telegram_chat_id: preferences.telegram_chat_id,
            telegram_available,
            strategy_compile_enabled: preferences.strategy_compile_enabled,
            optimizer_enabled: preferences.optimizer_enabled,
            bot_status_enabled: preferences.bot_status_enabled,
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

pub fn parse_notification_preferences(settings: &Value) -> NotificationPreferences {
    let root = settings.as_object();
    let notifications = root
        .and_then(|value| value.get("notifications"))
        .and_then(Value::as_object);
    let events = notifications
        .and_then(|value| value.get("events"))
        .and_then(Value::as_object);

    let defaults = NotificationPreferences::default();

    NotificationPreferences {
        in_app_enabled: notifications
            .and_then(|value| value.get("in_app_enabled"))
            .and_then(Value::as_bool)
            .unwrap_or(defaults.in_app_enabled),
        telegram_enabled: notifications
            .and_then(|value| value.get("telegram_enabled"))
            .and_then(Value::as_bool)
            .unwrap_or(defaults.telegram_enabled),
        telegram_chat_id: trimmed_string(notifications.and_then(|value| value.get("telegram_chat_id"))),
        strategy_compile_enabled: events
            .and_then(|value| value.get("strategy_compile"))
            .and_then(Value::as_bool)
            .unwrap_or(defaults.strategy_compile_enabled),
        optimizer_enabled: events
            .and_then(|value| value.get("optimizer"))
            .and_then(Value::as_bool)
            .unwrap_or(defaults.optimizer_enabled),
        bot_status_enabled: events
            .and_then(|value| value.get("bot_status"))
            .and_then(Value::as_bool)
            .unwrap_or(defaults.bot_status_enabled),
    }
}

pub fn merge_notification_preferences(
    settings: &Value,
    preferences: &NotificationPreferences,
) -> Value {
    let mut root = settings.as_object().cloned().unwrap_or_else(Map::new);
    root.insert(
        "notifications".to_string(),
        json!({
            "in_app_enabled": preferences.in_app_enabled,
            "telegram_enabled": preferences.telegram_enabled,
            "telegram_chat_id": preferences.telegram_chat_id,
            "events": {
                "strategy_compile": preferences.strategy_compile_enabled,
                "optimizer": preferences.optimizer_enabled,
                "bot_status": preferences.bot_status_enabled,
            }
        }),
    );
    Value::Object(root)
}
