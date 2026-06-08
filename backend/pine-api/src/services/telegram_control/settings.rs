use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::user_repo::UserRepository;
use crate::services::query::optional_trimmed;
use crate::services::speech_transcription::{
    check_transcription_health, SpeechTranscriptionHealth,
};
use crate::state::AppState;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct TelegramControlSettings {
    pub enabled: bool,
    pub voice_enabled: bool,
    pub ai_enabled: bool,
    pub context_ttl_hours: i64,
    pub group_chats_read_only: bool,
    pub allowed_command_groups: Vec<String>,
    pub allowed_ai_modes: Vec<String>,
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
                "market".to_string(),
            ],
            allowed_ai_modes: vec![
                "answer".to_string(),
                "summarize".to_string(),
                "explain".to_string(),
                "route".to_string(),
            ],
        }
    }
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateTelegramControlSettingsRequest {
    pub enabled: Option<bool>,
    pub voice_enabled: Option<bool>,
    pub ai_enabled: Option<bool>,
    pub context_ttl_hours: Option<i64>,
    pub group_chats_read_only: Option<bool>,
    pub allowed_command_groups: Option<Vec<String>>,
    pub allowed_ai_modes: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlCommandGroup {
    pub id: &'static str,
    pub label: &'static str,
    pub capabilities: &'static [&'static str],
}

#[derive(Debug, Serialize)]
pub struct TelegramControlSettingsResponse {
    pub settings: TelegramControlSettings,
    pub command_groups: Vec<TelegramControlCommandGroup>,
    pub speech: SpeechTranscriptionHealth,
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
        .map(sanitize_command_groups)
        .filter(|groups| !groups.is_empty())
        .unwrap_or(defaults.allowed_command_groups),
        allowed_ai_modes: string_array(control.and_then(|control| control.get("allowed_ai_modes")))
            .map(sanitize_ai_modes)
            .filter(|modes| !modes.is_empty())
            .unwrap_or(defaults.allowed_ai_modes),
    }
}

pub async fn get_control_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramControlSettingsResponse, ApiError> {
    let settings = load_user_settings(state, user_id).await?;
    control_settings_response(state, parse_telegram_control_settings(&settings)).await
}

pub async fn update_control_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateTelegramControlSettingsRequest,
) -> Result<TelegramControlSettingsResponse, ApiError> {
    let repo = user_repo(state);
    let profile = repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let mut current_settings = profile
        .map(|profile| profile.settings)
        .unwrap_or_else(empty_settings);
    let current_control = parse_telegram_control_settings(&current_settings);
    let next_control = apply_control_settings_update(current_control, req);
    let merged = merge_telegram_control_settings(&mut current_settings, &next_control)?;

    repo.update_profile(user_id, None, None, None, None, Some(merged))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    control_settings_response(state, next_control).await
}

pub fn command_group_for_capability(capability_id: &str) -> &'static str {
    match capability_id {
        "bot.list" | "bot.status" | "bot.start" | "bot.stop" | "portfolio.risk_summary" => "bots",
        "strategy.list" | "strategy.status" | "strategy.import" => "strategies",
        "scan.status" | "optimizer.run" | "optimizer.latest_run" => "scan",
        "chart.render_symbol"
        | "market.price"
        | "market.quote"
        | "market.ticker_24h"
        | "market.symbol_search" => "market",
        "stats.summary" | "workspace.stats" | "telegram.help" | "telegram.session"
        | "health.summary" | "paper.summary" | "system.ai_usage" => "status",
        "ai.answer" => "ai",
        _ => "other",
    }
}

pub fn command_group_catalog() -> Vec<TelegramControlCommandGroup> {
    vec![
        TelegramControlCommandGroup {
            id: "status",
            label: "Status",
            capabilities: &["workspace.stats", "telegram.help", "telegram.session"],
        },
        TelegramControlCommandGroup {
            id: "bots",
            label: "Bots",
            capabilities: &[
                "bot.list",
                "bot.status",
                "bot.start",
                "bot.stop",
                "portfolio.risk_summary",
            ],
        },
        TelegramControlCommandGroup {
            id: "strategies",
            label: "Strategies",
            capabilities: &["strategy.list", "strategy.status"],
        },
        TelegramControlCommandGroup {
            id: "scan",
            label: "Scans",
            capabilities: &["scan.status", "optimizer.run"],
        },
        TelegramControlCommandGroup {
            id: "market",
            label: "Market",
            capabilities: &[
                "chart.render_symbol",
                "market.price",
                "market.quote",
                "market.ticker_24h",
                "market.symbol_search",
            ],
        },
    ]
}

pub fn command_group_allowed(settings: &TelegramControlSettings, capability_id: &str) -> bool {
    let group = command_group_for_capability(capability_id);
    settings.allowed_command_groups.iter().any(|allowed| {
        allowed == group
            || allowed == "*"
            || (matches!(
                capability_id,
                "chart.render_symbol"
                    | "market.price"
                    | "market.quote"
                    | "market.ticker_24h"
                    | "market.symbol_search"
            ) && allowed == "status")
    })
}

pub fn ai_mode_allowed(settings: &TelegramControlSettings, mode: &str) -> bool {
    settings
        .allowed_ai_modes
        .iter()
        .any(|allowed| allowed == mode || allowed == "*")
}

pub fn is_group_chat_kind(kind: &str) -> bool {
    matches!(kind, "group" | "supergroup" | "channel")
}

async fn control_settings_response(
    state: &AppState,
    settings: TelegramControlSettings,
) -> Result<TelegramControlSettingsResponse, ApiError> {
    let speech = check_transcription_health(state.speech_config()).await;
    Ok(TelegramControlSettingsResponse {
        settings,
        command_groups: command_group_catalog(),
        speech,
    })
}

fn apply_control_settings_update(
    mut settings: TelegramControlSettings,
    req: UpdateTelegramControlSettingsRequest,
) -> TelegramControlSettings {
    if let Some(value) = req.enabled {
        settings.enabled = value;
    }
    if let Some(value) = req.voice_enabled {
        settings.voice_enabled = value;
    }
    if let Some(value) = req.ai_enabled {
        settings.ai_enabled = value;
    }
    if let Some(value) = req.context_ttl_hours {
        settings.context_ttl_hours = value.clamp(1, 24 * 30);
    }
    if let Some(value) = req.group_chats_read_only {
        settings.group_chats_read_only = value;
    }
    if let Some(groups) = req.allowed_command_groups {
        let groups = sanitize_command_groups(groups);
        if !groups.is_empty() {
            settings.allowed_command_groups = groups;
        }
    }
    if let Some(modes) = req.allowed_ai_modes {
        let modes = sanitize_ai_modes(modes);
        if !modes.is_empty() {
            settings.allowed_ai_modes = modes;
        }
    }
    settings
}

fn merge_telegram_control_settings(
    settings: &mut Value,
    control: &TelegramControlSettings,
) -> Result<Value, ApiError> {
    if !settings.is_object() {
        *settings = Value::Object(Map::new());
    }
    let control_json =
        serde_json::to_value(control).map_err(|error| ApiError::internal(error.to_string()))?;
    if let Value::Object(root) = settings {
        root.insert("telegram_control".to_string(), control_json);
    }
    Ok(settings.clone())
}

fn sanitize_command_groups(groups: Vec<String>) -> Vec<String> {
    let known = command_group_catalog()
        .into_iter()
        .map(|group| group.id)
        .collect::<Vec<_>>();
    sanitize_known_values(groups, &known, true)
}

fn sanitize_ai_modes(modes: Vec<String>) -> Vec<String> {
    sanitize_known_values(
        modes,
        &["answer", "summarize", "explain", "route", "draft"],
        false,
    )
}

fn sanitize_known_values(values: Vec<String>, known: &[&str], allow_wildcard: bool) -> Vec<String> {
    let mut result = Vec::new();
    for value in values {
        let normalized = value.trim().to_ascii_lowercase();
        if normalized.is_empty() {
            continue;
        }
        if allow_wildcard && normalized == "*" {
            return vec!["*".to_string()];
        }
        if known.iter().any(|known| known == &normalized) && !result.contains(&normalized) {
            result.push(normalized);
        }
    }
    result
}

async fn load_user_settings(state: &AppState, user_id: Uuid) -> Result<Value, ApiError> {
    let profile = user_repo(state)
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    Ok(profile
        .map(|profile| profile.settings)
        .unwrap_or_else(empty_settings))
}

fn user_repo(state: &AppState) -> UserRepository {
    UserRepository::new(state.db().pool().clone())
}

fn empty_settings() -> Value {
    json!({})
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
            .filter_map(|value| optional_trimmed(Some(value)))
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
        assert!(command_group_allowed(&settings, "portfolio.risk_summary"));
        assert!(command_group_allowed(&settings, "chart.render_symbol"));
        assert!(command_group_allowed(&settings, "market.price"));
        assert!(command_group_allowed(&settings, "system.ai_usage"));
        assert!(ai_mode_allowed(&settings, "route"));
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
                    "allowed_command_groups": ["status"],
                    "allowed_ai_modes": ["answer"]
                }
            }
        }));

        assert!(!settings.enabled);
        assert!(settings.voice_enabled);
        assert!(!settings.ai_enabled);
        assert_eq!(settings.context_ttl_hours, 72);
        assert!(command_group_allowed(&settings, "stats.summary"));
        assert!(command_group_allowed(&settings, "chart.render_symbol"));
        assert!(command_group_allowed(&settings, "market.price"));
        assert!(command_group_allowed(&settings, "market.quote"));
        assert!(command_group_allowed(&settings, "market.ticker_24h"));
        assert!(!command_group_allowed(&settings, "bot.status"));
        assert!(ai_mode_allowed(&settings, "answer"));
        assert!(!ai_mode_allowed(&settings, "route"));
    }

    #[test]
    fn update_sanitizes_groups_modes_and_ttl() {
        let settings = apply_control_settings_update(
            TelegramControlSettings::default(),
            UpdateTelegramControlSettingsRequest {
                enabled: Some(false),
                voice_enabled: Some(true),
                ai_enabled: None,
                context_ttl_hours: Some(9999),
                group_chats_read_only: None,
                allowed_command_groups: Some(vec![
                    "bots".to_string(),
                    "unknown".to_string(),
                    "BOTS".to_string(),
                ]),
                allowed_ai_modes: Some(vec!["draft".to_string(), "bad".to_string()]),
            },
        );

        assert!(!settings.enabled);
        assert!(settings.voice_enabled);
        assert_eq!(settings.context_ttl_hours, 24 * 30);
        assert_eq!(settings.allowed_command_groups, vec!["bots"]);
        assert_eq!(settings.allowed_ai_modes, vec!["draft"]);
    }
}
