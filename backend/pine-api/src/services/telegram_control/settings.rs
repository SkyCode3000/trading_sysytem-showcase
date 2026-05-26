use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct TelegramControlSettings {
    pub enabled: bool,
    pub voice_enabled: bool,
    pub ai_enabled: bool,
    pub context_ttl_hours: i64,
    pub group_chats_read_only: bool,
    pub allowed_command_groups: Vec<String>,
}

impl Default for TelegramControlSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            voice_enabled: false,
            ai_enabled: true,
            context_ttl_hours: 24,
            group_chats_read_only: true,
            allowed_command_groups: vec![
                "status".to_string(),
                "bots".to_string(),
                "strategies".to_string(),
                "scan".to_string(),
                "jobs".to_string(),
                "delivery".to_string(),
            ],
        }
    }
}

pub fn parse_telegram_control_settings(settings: &Value) -> TelegramControlSettings {
    let defaults = TelegramControlSettings::default();
    let root = settings.as_object();
    let control = root
        .and_then(|root| root.get("telegram_control"))
        .and_then(Value::as_object)
        .or_else(|| {
            root.and_then(|root| root.get("telegram"))
                .and_then(Value::as_object)
                .and_then(|telegram| telegram.get("control"))
                .and_then(Value::as_object)
        });

    TelegramControlSettings {
        enabled: bool_value(control, "enabled").unwrap_or(defaults.enabled),
        voice_enabled: bool_value(control, "voice_enabled").unwrap_or(defaults.voice_enabled),
        ai_enabled: bool_value(control, "ai_enabled").unwrap_or(defaults.ai_enabled),
        context_ttl_hours: int_value(control, "context_ttl_hours")
            .filter(|value| (1..=24 * 30).contains(value))
            .unwrap_or(defaults.context_ttl_hours),
        group_chats_read_only: bool_value(control, "group_chats_read_only")
            .unwrap_or(defaults.group_chats_read_only),
        allowed_command_groups: string_array(
            control.and_then(|control| control.get("allowed_command_groups")),
        )
        .filter(|groups| !groups.is_empty())
        .unwrap_or(defaults.allowed_command_groups),
    }
}

pub fn command_group_for_capability(capability_id: &str) -> &'static str {
    match capability_id {
        "bot.list" | "bot.status" | "bot.start" | "bot.stop" => "bots",
        "strategy.list" | "strategy.status" => "strategies",
        "scan.status" | "optimizer.run" | "optimizer.latest_run" => "scan",
        "ops.jobs" | "ops.job_status" => "jobs",
        "delivery.events" => "delivery",
        "stats.summary" | "health.summary" | "paper.summary" => "status",
        "ai.answer" => "ai",
        _ => "other",
    }
}

pub fn command_group_allowed(settings: &TelegramControlSettings, capability_id: &str) -> bool {
    let group = command_group_for_capability(capability_id);
    settings
        .allowed_command_groups
        .iter()
        .any(|allowed| allowed == group || allowed == "*")
}

pub fn is_group_chat_kind(kind: &str) -> bool {
    matches!(kind, "group" | "supergroup" | "channel")
}

fn bool_value(object: Option<&serde_json::Map<String, Value>>, key: &str) -> Option<bool> {
    object
        .and_then(|object| object.get(key))
        .and_then(Value::as_bool)
}

fn int_value(object: Option<&serde_json::Map<String, Value>>, key: &str) -> Option<i64> {
    object
        .and_then(|object| object.get(key))
        .and_then(Value::as_i64)
}

fn string_array(value: Option<&Value>) -> Option<Vec<String>> {
    value.map(|value| {
        value
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned)
            .collect()
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn control_settings_default_to_ai_on_voice_off() {
        let settings = parse_telegram_control_settings(&json!({}));

        assert!(settings.enabled);
        assert!(settings.ai_enabled);
        assert!(!settings.voice_enabled);
        assert!(settings.group_chats_read_only);
        assert!(command_group_allowed(&settings, "bot.status"));
    }

    #[test]
    fn control_settings_parse_nested_overrides() {
        let settings = parse_telegram_control_settings(&json!({
            "telegram": {
                "control": {
                    "enabled": false,
                    "voice_enabled": true,
                    "ai_enabled": false,
                    "context_ttl_hours": 72,
                    "allowed_command_groups": ["status"]
                }
            }
        }));

        assert!(!settings.enabled);
        assert!(settings.voice_enabled);
        assert!(!settings.ai_enabled);
        assert_eq!(settings.context_ttl_hours, 72);
        assert!(command_group_allowed(&settings, "stats.summary"));
        assert!(!command_group_allowed(&settings, "bot.status"));
    }
}
