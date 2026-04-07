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
    pub strategy_compile_queued_enabled: bool,
    pub strategy_compile_started_enabled: bool,
    pub strategy_compile_completed_enabled: bool,
    pub strategy_compile_failed_enabled: bool,
    pub optimizer_queued_enabled: bool,
    pub optimizer_started_enabled: bool,
    pub optimizer_canceling_enabled: bool,
    pub optimizer_completed_enabled: bool,
    pub optimizer_failed_enabled: bool,
    pub optimizer_canceled_enabled: bool,
    pub bot_running_enabled: bool,
    pub bot_stopped_enabled: bool,
    pub bot_error_enabled: bool,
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
            strategy_compile_queued_enabled: false,
            strategy_compile_started_enabled: false,
            strategy_compile_completed_enabled: true,
            strategy_compile_failed_enabled: true,
            optimizer_queued_enabled: true,
            optimizer_started_enabled: true,
            optimizer_canceling_enabled: true,
            optimizer_completed_enabled: true,
            optimizer_failed_enabled: true,
            optimizer_canceled_enabled: true,
            bot_running_enabled: true,
            bot_stopped_enabled: true,
            bot_error_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationChannelSettingsResponse {
    pub in_app_enabled: bool,
    pub telegram_enabled: bool,
    pub telegram_chat_id: Option<String>,
    pub telegram_available: bool,
    pub telegram_source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationGroupSettingsResponse {
    pub strategy_compile_enabled: bool,
    pub optimizer_enabled: bool,
    pub bot_status_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationEventSettingsResponse {
    pub strategy_compile_queued_enabled: bool,
    pub strategy_compile_started_enabled: bool,
    pub strategy_compile_completed_enabled: bool,
    pub strategy_compile_failed_enabled: bool,
    pub optimizer_queued_enabled: bool,
    pub optimizer_started_enabled: bool,
    pub optimizer_canceling_enabled: bool,
    pub optimizer_completed_enabled: bool,
    pub optimizer_failed_enabled: bool,
    pub optimizer_canceled_enabled: bool,
    pub bot_running_enabled: bool,
    pub bot_stopped_enabled: bool,
    pub bot_error_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationSettingsResponse {
    pub channels: NotificationChannelSettingsResponse,
    pub groups: NotificationGroupSettingsResponse,
    pub events: NotificationEventSettingsResponse,
}

impl NotificationSettingsResponse {
    pub fn from_preferences(
        preferences: NotificationPreferences,
        telegram_available: bool,
        telegram_source: impl Into<String>,
    ) -> Self {
        Self {
            channels: NotificationChannelSettingsResponse {
                in_app_enabled: preferences.in_app_enabled,
                telegram_enabled: preferences.telegram_enabled,
                telegram_chat_id: preferences.telegram_chat_id,
                telegram_available,
                telegram_source: telegram_source.into(),
            },
            groups: NotificationGroupSettingsResponse {
                strategy_compile_enabled: preferences.strategy_compile_enabled,
                optimizer_enabled: preferences.optimizer_enabled,
                bot_status_enabled: preferences.bot_status_enabled,
            },
            events: NotificationEventSettingsResponse {
                strategy_compile_queued_enabled: preferences.strategy_compile_queued_enabled,
                strategy_compile_started_enabled: preferences.strategy_compile_started_enabled,
                strategy_compile_completed_enabled: preferences.strategy_compile_completed_enabled,
                strategy_compile_failed_enabled: preferences.strategy_compile_failed_enabled,
                optimizer_queued_enabled: preferences.optimizer_queued_enabled,
                optimizer_started_enabled: preferences.optimizer_started_enabled,
                optimizer_canceling_enabled: preferences.optimizer_canceling_enabled,
                optimizer_completed_enabled: preferences.optimizer_completed_enabled,
                optimizer_failed_enabled: preferences.optimizer_failed_enabled,
                optimizer_canceled_enabled: preferences.optimizer_canceled_enabled,
                bot_running_enabled: preferences.bot_running_enabled,
                bot_stopped_enabled: preferences.bot_stopped_enabled,
                bot_error_enabled: preferences.bot_error_enabled,
            },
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

fn bool_value(object: Option<&Map<String, Value>>, key: &str) -> Option<bool> {
    object
        .and_then(|value| value.get(key))
        .and_then(Value::as_bool)
}

fn nested_object<'a>(
    object: Option<&'a Map<String, Value>>,
    key: &str,
) -> Option<&'a Map<String, Value>> {
    object
        .and_then(|value| value.get(key))
        .and_then(Value::as_object)
}

fn event_enabled(explicit: Option<bool>, group_enabled: bool, default_when_enabled: bool) -> bool {
    explicit.unwrap_or({
        if group_enabled {
            default_when_enabled
        } else {
            false
        }
    })
}

pub fn parse_notification_preferences(settings: &Value) -> NotificationPreferences {
    let root = settings.as_object();
    let notifications = root
        .and_then(|value| value.get("notifications"))
        .and_then(Value::as_object);
    let channels = nested_object(notifications, "channels");
    let groups = nested_object(notifications, "groups");
    let events = nested_object(notifications, "events");
    let strategy_compile_events = nested_object(events, "strategy_compile");
    let optimizer_events = nested_object(events, "optimizer");
    let bot_events = nested_object(events, "bot_status");

    let defaults = NotificationPreferences::default();

    let strategy_compile_enabled = bool_value(groups, "strategy_compile_enabled")
        .or_else(|| bool_value(events, "strategy_compile"))
        .unwrap_or(defaults.strategy_compile_enabled);
    let optimizer_enabled = bool_value(groups, "optimizer_enabled")
        .or_else(|| bool_value(events, "optimizer"))
        .unwrap_or(defaults.optimizer_enabled);
    let bot_status_enabled = bool_value(groups, "bot_status_enabled")
        .or_else(|| bool_value(events, "bot_status"))
        .unwrap_or(defaults.bot_status_enabled);

    NotificationPreferences {
        in_app_enabled: bool_value(channels, "in_app_enabled")
            .or_else(|| bool_value(notifications, "in_app_enabled"))
            .unwrap_or(defaults.in_app_enabled),
        telegram_enabled: bool_value(channels, "telegram_enabled")
            .or_else(|| bool_value(notifications, "telegram_enabled"))
            .unwrap_or(defaults.telegram_enabled),
        telegram_chat_id: trimmed_string(
            channels
                .and_then(|value| value.get("telegram_chat_id"))
                .or_else(|| notifications.and_then(|value| value.get("telegram_chat_id"))),
        ),
        strategy_compile_enabled,
        optimizer_enabled,
        bot_status_enabled,
        strategy_compile_queued_enabled: event_enabled(
            bool_value(strategy_compile_events, "queued"),
            strategy_compile_enabled,
            defaults.strategy_compile_queued_enabled,
        ),
        strategy_compile_started_enabled: event_enabled(
            bool_value(strategy_compile_events, "started"),
            strategy_compile_enabled,
            defaults.strategy_compile_started_enabled,
        ),
        strategy_compile_completed_enabled: event_enabled(
            bool_value(strategy_compile_events, "completed"),
            strategy_compile_enabled,
            defaults.strategy_compile_completed_enabled,
        ),
        strategy_compile_failed_enabled: event_enabled(
            bool_value(strategy_compile_events, "failed"),
            strategy_compile_enabled,
            defaults.strategy_compile_failed_enabled,
        ),
        optimizer_queued_enabled: event_enabled(
            bool_value(optimizer_events, "queued"),
            optimizer_enabled,
            defaults.optimizer_queued_enabled,
        ),
        optimizer_started_enabled: event_enabled(
            bool_value(optimizer_events, "started"),
            optimizer_enabled,
            defaults.optimizer_started_enabled,
        ),
        optimizer_canceling_enabled: event_enabled(
            bool_value(optimizer_events, "canceling"),
            optimizer_enabled,
            defaults.optimizer_canceling_enabled,
        ),
        optimizer_completed_enabled: event_enabled(
            bool_value(optimizer_events, "completed"),
            optimizer_enabled,
            defaults.optimizer_completed_enabled,
        ),
        optimizer_failed_enabled: event_enabled(
            bool_value(optimizer_events, "failed"),
            optimizer_enabled,
            defaults.optimizer_failed_enabled,
        ),
        optimizer_canceled_enabled: event_enabled(
            bool_value(optimizer_events, "canceled"),
            optimizer_enabled,
            defaults.optimizer_canceled_enabled,
        ),
        bot_running_enabled: event_enabled(
            bool_value(bot_events, "running"),
            bot_status_enabled,
            defaults.bot_running_enabled,
        ),
        bot_stopped_enabled: event_enabled(
            bool_value(bot_events, "stopped"),
            bot_status_enabled,
            defaults.bot_stopped_enabled,
        ),
        bot_error_enabled: event_enabled(
            bool_value(bot_events, "error"),
            bot_status_enabled,
            defaults.bot_error_enabled,
        ),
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
            "channels": {
                "in_app_enabled": preferences.in_app_enabled,
                "telegram_enabled": preferences.telegram_enabled,
                "telegram_chat_id": preferences.telegram_chat_id,
            },
            "groups": {
                "strategy_compile_enabled": preferences.strategy_compile_enabled,
                "optimizer_enabled": preferences.optimizer_enabled,
                "bot_status_enabled": preferences.bot_status_enabled,
            },
            "events": {
                "strategy_compile": {
                    "queued": preferences.strategy_compile_queued_enabled,
                    "started": preferences.strategy_compile_started_enabled,
                    "completed": preferences.strategy_compile_completed_enabled,
                    "failed": preferences.strategy_compile_failed_enabled,
                },
                "optimizer": {
                    "queued": preferences.optimizer_queued_enabled,
                    "started": preferences.optimizer_started_enabled,
                    "canceling": preferences.optimizer_canceling_enabled,
                    "completed": preferences.optimizer_completed_enabled,
                    "failed": preferences.optimizer_failed_enabled,
                    "canceled": preferences.optimizer_canceled_enabled,
                },
                "bot_status": {
                    "running": preferences.bot_running_enabled,
                    "stopped": preferences.bot_stopped_enabled,
                    "error": preferences.bot_error_enabled,
                }
            }
        }),
    );
    Value::Object(root)
}
