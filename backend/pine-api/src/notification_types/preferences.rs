use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationPreferences {
    pub in_app_enabled: bool,
    pub telegram_enabled: bool,
    pub telegram_chat_id: Option<String>,
    pub telegram_dedupe_window_seconds: i32,
    pub script_compile_enabled: bool,
    pub optimizer_enabled: bool,
    pub bot_status_enabled: bool,
    pub script_compile_queued_enabled: bool,
    pub script_compile_started_enabled: bool,
    pub script_compile_completed_enabled: bool,
    pub script_compile_failed_enabled: bool,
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
            telegram_dedupe_window_seconds: 300,
            script_compile_enabled: true,
            optimizer_enabled: true,
            bot_status_enabled: true,
            script_compile_queued_enabled: false,
            script_compile_started_enabled: false,
            script_compile_completed_enabled: true,
            script_compile_failed_enabled: true,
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

fn i32_value(object: Option<&Map<String, Value>>, key: &str) -> Option<i32> {
    object
        .and_then(|value| value.get(key))
        .and_then(Value::as_i64)
        .and_then(|value| i32::try_from(value).ok())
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
    explicit.unwrap_or(if group_enabled {
        default_when_enabled
    } else {
        false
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
    let frequency = nested_object(notifications, "frequency");
    let script_compile_events = nested_object(events, "script_compile");
    let optimizer_events = nested_object(events, "optimizer");
    let bot_events = nested_object(events, "bot_status");

    let defaults = NotificationPreferences::default();

    let script_compile_enabled = bool_value(groups, "script_compile_enabled")
        .or_else(|| bool_value(events, "script_compile"))
        .unwrap_or(defaults.script_compile_enabled);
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
        telegram_dedupe_window_seconds: i32_value(frequency, "telegram_dedupe_window_seconds")
            .or_else(|| i32_value(notifications, "telegram_dedupe_window_seconds"))
            .filter(|value| (0..=86_400).contains(value))
            .unwrap_or(defaults.telegram_dedupe_window_seconds),
        script_compile_enabled,
        optimizer_enabled,
        bot_status_enabled,
        script_compile_queued_enabled: event_enabled(
            bool_value(script_compile_events, "queued"),
            script_compile_enabled,
            defaults.script_compile_queued_enabled,
        ),
        script_compile_started_enabled: event_enabled(
            bool_value(script_compile_events, "started"),
            script_compile_enabled,
            defaults.script_compile_started_enabled,
        ),
        script_compile_completed_enabled: event_enabled(
            bool_value(script_compile_events, "completed"),
            script_compile_enabled,
            defaults.script_compile_completed_enabled,
        ),
        script_compile_failed_enabled: event_enabled(
            bool_value(script_compile_events, "failed"),
            script_compile_enabled,
            defaults.script_compile_failed_enabled,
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
            "frequency": {
                "telegram_dedupe_window_seconds": preferences.telegram_dedupe_window_seconds,
            },
            "groups": {
                "script_compile_enabled": preferences.script_compile_enabled,
                "optimizer_enabled": preferences.optimizer_enabled,
                "bot_status_enabled": preferences.bot_status_enabled,
            },
            "events": {
                "script_compile": {
                    "queued": preferences.script_compile_queued_enabled,
                    "started": preferences.script_compile_started_enabled,
                    "completed": preferences.script_compile_completed_enabled,
                    "failed": preferences.script_compile_failed_enabled,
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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn parses_notification_frequency_with_safe_default() {
        let parsed = parse_notification_preferences(&json!({
            "notifications": {
                "frequency": {
                    "telegram_dedupe_window_seconds": 900
                }
            }
        }));
        assert_eq!(parsed.telegram_dedupe_window_seconds, 900);

        let invalid = parse_notification_preferences(&json!({
            "notifications": {
                "frequency": {
                    "telegram_dedupe_window_seconds": 90_000
                }
            }
        }));
        assert_eq!(
            invalid.telegram_dedupe_window_seconds,
            NotificationPreferences::default().telegram_dedupe_window_seconds
        );
    }

    #[test]
    fn merge_notification_preferences_writes_frequency() {
        let preferences = NotificationPreferences {
            telegram_dedupe_window_seconds: 3600,
            ..Default::default()
        };
        let merged = merge_notification_preferences(&json!({}), &preferences);
        assert_eq!(
            merged["notifications"]["frequency"]["telegram_dedupe_window_seconds"],
            3600
        );
    }
}
