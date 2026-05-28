use std::collections::BTreeMap;

use serde::Serialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_user_settings_repo::{
    empty_telegram_control_user_settings, TelegramControlUserSettingsRepository,
};
use crate::state::AppState;

const PAGINATION_KEY: &str = "pagination";
const CHART_THEME_KEY: &str = "chart_theme";
const CLEANUP_KEY: &str = "cleanup";

pub(crate) const PAGE_STRATEGIES: &str = "strategies";
pub(crate) const PAGE_BOTS: &str = "bots";
pub(crate) const PAGE_BOT_TRADES: &str = "bot_trades";
pub(crate) const PAGE_STRATEGY_TRADES: &str = "strategy_trades";
pub(crate) const PAGE_AI_HISTORY: &str = "ai_history";

pub(crate) const CLEANUP_INPUT_VALUES: &str = "input_values";
pub(crate) const CLEANUP_FILES: &str = "files";
pub(crate) const CLEANUP_AI_PROMPTS: &str = "ai_prompts";
pub(crate) const CLEANUP_COMMANDS: &str = "commands";
pub(crate) const CLEANUP_VOICE: &str = "voice";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum TelegramChartTheme {
    Dark,
    Light,
}

impl TelegramChartTheme {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Dark => "dark",
            Self::Light => "light",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Dark => "Dark",
            Self::Light => "Light",
        }
    }

    pub(crate) fn render_theme_id(self) -> &'static str {
        match self {
            Self::Dark => "dark-pro",
            Self::Light => "light-pro",
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "dark" | "dark-pro" | "night" => Some(Self::Dark),
            "light" | "light-pro" | "day" => Some(Self::Light),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramPaginationList {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default: i64,
    pub(crate) min: i64,
    pub(crate) max: i64,
}

pub(crate) const PAGINATION_LIST_OPTIONS: &[TelegramPaginationList] = &[
    TelegramPaginationList {
        key: PAGE_STRATEGIES,
        callback_key: "strat",
        label: "Strategies",
        default: 10,
        min: 1,
        max: 25,
    },
    TelegramPaginationList {
        key: PAGE_BOTS,
        callback_key: "bots",
        label: "Bots",
        default: 10,
        min: 1,
        max: 50,
    },
    TelegramPaginationList {
        key: PAGE_BOT_TRADES,
        callback_key: "bfill",
        label: "Bot trades",
        default: 4,
        min: 1,
        max: 20,
    },
    TelegramPaginationList {
        key: PAGE_STRATEGY_TRADES,
        callback_key: "strfill",
        label: "Strategy trades",
        default: 3,
        min: 1,
        max: 12,
    },
    TelegramPaginationList {
        key: PAGE_AI_HISTORY,
        callback_key: "ai",
        label: "AI history",
        default: 10,
        min: 1,
        max: 30,
    },
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramCleanupOption {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default: bool,
}

pub(crate) const CLEANUP_OPTIONS: &[TelegramCleanupOption] = &[
    TelegramCleanupOption {
        key: CLEANUP_INPUT_VALUES,
        callback_key: "values",
        label: "Input values",
        default: true,
    },
    TelegramCleanupOption {
        key: CLEANUP_FILES,
        callback_key: "files",
        label: "Files",
        default: true,
    },
    TelegramCleanupOption {
        key: CLEANUP_AI_PROMPTS,
        callback_key: "ai",
        label: "AI prompts",
        default: false,
    },
    TelegramCleanupOption {
        key: CLEANUP_COMMANDS,
        callback_key: "cmd",
        label: "Commands",
        default: false,
    },
    TelegramCleanupOption {
        key: CLEANUP_VOICE,
        callback_key: "voice",
        label: "Voice",
        default: false,
    },
];

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramCleanupPreferences {
    pub(crate) enabled: bool,
    pub(crate) categories: BTreeMap<String, bool>,
}

impl Default for TelegramCleanupPreferences {
    fn default() -> Self {
        Self {
            enabled: false,
            categories: CLEANUP_OPTIONS
                .iter()
                .map(|option| (option.key.to_string(), option.default))
                .collect(),
        }
    }
}

impl TelegramCleanupPreferences {
    pub(crate) fn enabled_for(&self, key: &str) -> bool {
        self.enabled
            && self
                .categories
                .get(key)
                .copied()
                .or_else(|| cleanup_option_by_key(key).map(|option| option.default))
                .unwrap_or(false)
    }
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramUiPreferences {
    pub(crate) page_sizes: BTreeMap<String, i64>,
    pub(crate) chart_theme: TelegramChartTheme,
    pub(crate) cleanup: TelegramCleanupPreferences,
}

impl Default for TelegramUiPreferences {
    fn default() -> Self {
        let page_sizes = PAGINATION_LIST_OPTIONS
            .iter()
            .map(|option| (option.key.to_string(), option.default))
            .collect();
        Self {
            page_sizes,
            chart_theme: TelegramChartTheme::Dark,
            cleanup: TelegramCleanupPreferences::default(),
        }
    }
}

impl TelegramUiPreferences {
    pub(crate) fn page_size(&self, key: &str) -> i64 {
        self.page_sizes
            .get(key)
            .copied()
            .or_else(|| pagination_option_by_key(key).map(|option| option.default))
            .unwrap_or(10)
    }
}

pub(crate) async fn load_ui_preferences(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let settings = load_settings(state, user_id, chat_id).await?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn resolve_page_size(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    key: &str,
    requested: i64,
) -> Result<i64, ApiError> {
    let Some(option) = pagination_option_by_key(key) else {
        return Ok(requested.max(1));
    };
    let requested = requested.clamp(option.min, option.max);
    if requested != option.default {
        return Ok(requested);
    }
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    Ok(preferences
        .page_size(option.key)
        .clamp(option.min, option.max))
}

pub(crate) async fn adjust_page_size(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
    delta: i64,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = pagination_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram pagination list.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    let next = (preferences.page_size(option.key) + delta).clamp(option.min, option.max);
    upsert_page_size(&mut settings, option.key, next)?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn set_page_size(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
    value: i64,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = pagination_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram pagination list.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    upsert_page_size(
        &mut settings,
        option.key,
        value.clamp(option.min, option.max),
    )?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn save_chart_theme(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    theme: TelegramChartTheme,
) -> Result<TelegramUiPreferences, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    object.insert(CHART_THEME_KEY.to_string(), json!(theme.as_str()));
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn toggle_cleanup_preference(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    ensure_object(&mut settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let cleanup = object.entry(CLEANUP_KEY).or_insert_with(|| json!({}));
    if !cleanup.is_object() {
        *cleanup = json!({});
    }
    let Some(cleanup) = cleanup.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };

    if matches!(callback_key, "enabled" | "all") {
        cleanup.insert("enabled".to_string(), json!(!preferences.cleanup.enabled));
    } else if let Some(option) = cleanup_option_by_callback(callback_key) {
        cleanup.insert(
            option.key.to_string(),
            json!(!preferences.cleanup.enabled_for(option.key)),
        );
    } else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram cleanup setting.",
        ));
    }

    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) fn pagination_option_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramPaginationList> {
    PAGINATION_LIST_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
}

pub(crate) fn pagination_option_by_key(key: &str) -> Option<&'static TelegramPaginationList> {
    PAGINATION_LIST_OPTIONS
        .iter()
        .find(|option| option.key == key)
}

pub(crate) fn cleanup_option_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramCleanupOption> {
    CLEANUP_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
}

pub(crate) fn cleanup_option_by_key(key: &str) -> Option<&'static TelegramCleanupOption> {
    CLEANUP_OPTIONS.iter().find(|option| option.key == key)
}

fn parse_ui_preferences(settings: &Value) -> TelegramUiPreferences {
    let mut preferences = TelegramUiPreferences::default();
    let pagination = settings.get(PAGINATION_KEY).and_then(Value::as_object);
    for option in PAGINATION_LIST_OPTIONS {
        let value = pagination
            .and_then(|pagination| pagination.get(option.key))
            .and_then(Value::as_i64)
            .unwrap_or(option.default)
            .clamp(option.min, option.max);
        preferences.page_sizes.insert(option.key.to_string(), value);
    }
    if let Some(theme) = settings
        .get(CHART_THEME_KEY)
        .and_then(Value::as_str)
        .and_then(TelegramChartTheme::parse)
    {
        preferences.chart_theme = theme;
    }
    let cleanup = settings.get(CLEANUP_KEY).and_then(Value::as_object);
    preferences.cleanup.enabled = cleanup
        .and_then(|cleanup| cleanup.get("enabled"))
        .and_then(Value::as_bool)
        .unwrap_or(preferences.cleanup.enabled);
    for option in CLEANUP_OPTIONS {
        let enabled = cleanup
            .and_then(|cleanup| cleanup.get(option.key))
            .and_then(Value::as_bool)
            .unwrap_or(option.default);
        preferences
            .cleanup
            .categories
            .insert(option.key.to_string(), enabled);
    }
    preferences
}

async fn load_settings(state: &AppState, user_id: Uuid, chat_id: &str) -> Result<Value, ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    load_settings_with_repo(&repo, user_id, chat_id).await
}

async fn load_settings_with_repo(
    repo: &TelegramControlUserSettingsRepository,
    user_id: Uuid,
    chat_id: &str,
) -> Result<Value, ApiError> {
    Ok(repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings))
}

fn upsert_page_size(settings: &mut Value, key: &str, value: i64) -> Result<(), ApiError> {
    ensure_object(settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let pagination = object.entry(PAGINATION_KEY).or_insert_with(|| json!({}));
    if !pagination.is_object() {
        *pagination = json!({});
    }
    let Some(pagination) = pagination.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    pagination.insert(key.to_string(), json!(value));
    Ok(())
}

fn ensure_object(value: &mut Value) -> Result<(), ApiError> {
    if value.is_object() {
        return Ok(());
    }
    if value.is_null() {
        *value = json!({});
        return Ok(());
    }
    Err(ApiError::internal(
        "Telegram UI settings are not an object.",
    ))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn parses_ui_preferences_with_clamped_page_sizes() {
        let preferences = parse_ui_preferences(&json!({
            "pagination": {
                "strategies": 40,
                "bot_trades": 0
            },
            "chart_theme": "light",
            "cleanup": {
                "enabled": true,
                "ai_prompts": true,
                "commands": false
            }
        }));

        assert_eq!(preferences.page_size(PAGE_STRATEGIES), 25);
        assert_eq!(preferences.page_size(PAGE_BOT_TRADES), 1);
        assert_eq!(preferences.page_size(PAGE_AI_HISTORY), 10);
        assert_eq!(preferences.chart_theme, TelegramChartTheme::Light);
        assert!(preferences.cleanup.enabled_for(CLEANUP_INPUT_VALUES));
        assert!(preferences.cleanup.enabled_for(CLEANUP_AI_PROMPTS));
        assert!(!preferences.cleanup.enabled_for(CLEANUP_COMMANDS));
    }
}
