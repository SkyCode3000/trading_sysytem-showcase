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
const REPLY_KEYBOARD_KEY: &str = "reply_keyboard";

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

pub(crate) const KEYBOARD_STRATEGIES: &str = "strategies";
pub(crate) const KEYBOARD_BOTS: &str = "bots";
pub(crate) const KEYBOARD_MARKET: &str = "market";
pub(crate) const KEYBOARD_STATS: &str = "stats";
pub(crate) const KEYBOARD_SETTINGS: &str = "settings";
pub(crate) const KEYBOARD_NEW_CARD: &str = "new_card";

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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct TelegramReplyKeyboardOption {
    pub(crate) key: &'static str,
    pub(crate) callback_key: &'static str,
    pub(crate) label: &'static str,
    pub(crate) default_enabled: bool,
}

pub(crate) const REPLY_KEYBOARD_OPTIONS: &[TelegramReplyKeyboardOption] = &[
    TelegramReplyKeyboardOption {
        key: KEYBOARD_STRATEGIES,
        callback_key: "strat",
        label: "Strategies",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_BOTS,
        callback_key: "bots",
        label: "Bots",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_MARKET,
        callback_key: "market",
        label: "Market",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_STATS,
        callback_key: "stats",
        label: "Stats",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_SETTINGS,
        callback_key: "settings",
        label: "Settings",
        default_enabled: true,
    },
    TelegramReplyKeyboardOption {
        key: KEYBOARD_NEW_CARD,
        callback_key: "new",
        label: "New Card",
        default_enabled: true,
    },
];

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramReplyKeyboardItemPreference {
    pub(crate) key: String,
    pub(crate) callback_key: String,
    pub(crate) label: String,
    pub(crate) enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramReplyKeyboardPreferences {
    pub(crate) items: Vec<TelegramReplyKeyboardItemPreference>,
}

impl Default for TelegramReplyKeyboardPreferences {
    fn default() -> Self {
        Self {
            items: REPLY_KEYBOARD_OPTIONS
                .iter()
                .map(default_reply_keyboard_item)
                .collect(),
        }
    }
}

impl TelegramReplyKeyboardPreferences {
    pub(crate) fn rows(&self) -> Vec<Vec<String>> {
        let labels = self
            .items
            .iter()
            .filter(|item| item.enabled)
            .map(|item| item.label.clone())
            .collect::<Vec<_>>();
        if labels.is_empty() {
            return TelegramReplyKeyboardPreferences::default().rows();
        }
        labels
            .chunks(3)
            .map(|chunk| chunk.to_vec())
            .collect::<Vec<_>>()
    }

    pub(crate) fn version_signature(&self) -> String {
        self.items
            .iter()
            .map(|item| {
                format!(
                    "{}{}",
                    item.callback_key,
                    if item.enabled { "1" } else { "0" }
                )
            })
            .collect::<Vec<_>>()
            .join(".")
    }
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramUiPreferences {
    pub(crate) page_sizes: BTreeMap<String, i64>,
    pub(crate) chart_theme: TelegramChartTheme,
    pub(crate) cleanup: TelegramCleanupPreferences,
    pub(crate) reply_keyboard: TelegramReplyKeyboardPreferences,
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
            reply_keyboard: TelegramReplyKeyboardPreferences::default(),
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

    pub(crate) fn reply_keyboard_rows(&self) -> Vec<Vec<String>> {
        self.reply_keyboard.rows()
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

pub(crate) async fn toggle_reply_keyboard_button(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = reply_keyboard_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram keyboard button.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    let currently_enabled = preferences
        .reply_keyboard
        .items
        .iter()
        .find(|item| item.key == option.key)
        .map(|item| item.enabled)
        .unwrap_or(option.default_enabled);
    let enabled_count = preferences
        .reply_keyboard
        .items
        .iter()
        .filter(|item| item.enabled)
        .count();
    let next_enabled = !currently_enabled || enabled_count > 1;
    upsert_reply_keyboard_enabled(&mut settings, option.key, next_enabled)?;
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_ui_preferences(&settings))
}

pub(crate) async fn move_reply_keyboard_button(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    callback_key: &str,
    delta: i64,
) -> Result<TelegramUiPreferences, ApiError> {
    let Some(option) = reply_keyboard_option_by_callback(callback_key) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram keyboard button.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = load_settings_with_repo(&repo, user_id, chat_id).await?;
    let preferences = parse_ui_preferences(&settings);
    let mut order = preferences
        .reply_keyboard
        .items
        .iter()
        .map(|item| item.key.clone())
        .collect::<Vec<_>>();
    if let Some(index) = order.iter().position(|key| key == option.key) {
        let next_index = (index as i64 + delta).clamp(0, order.len().saturating_sub(1) as i64);
        order.swap(index, next_index as usize);
    }
    upsert_reply_keyboard_order(&mut settings, &order)?;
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

pub(crate) fn reply_keyboard_option_by_callback(
    callback_key: &str,
) -> Option<&'static TelegramReplyKeyboardOption> {
    REPLY_KEYBOARD_OPTIONS
        .iter()
        .find(|option| option.callback_key == callback_key)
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
    preferences.reply_keyboard = parse_reply_keyboard_preferences(settings);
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

fn upsert_reply_keyboard_enabled(
    settings: &mut Value,
    key: &str,
    enabled: bool,
) -> Result<(), ApiError> {
    let keyboard = ensure_reply_keyboard_object(settings)?;
    let enabled_map = keyboard.entry("enabled").or_insert_with(|| json!({}));
    if !enabled_map.is_object() {
        *enabled_map = json!({});
    }
    let Some(enabled_map) = enabled_map.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    enabled_map.insert(key.to_string(), json!(enabled));
    Ok(())
}

fn upsert_reply_keyboard_order(settings: &mut Value, order: &[String]) -> Result<(), ApiError> {
    let keyboard = ensure_reply_keyboard_object(settings)?;
    keyboard.insert("order".to_string(), json!(order));
    Ok(())
}

fn ensure_reply_keyboard_object(
    settings: &mut Value,
) -> Result<&mut serde_json::Map<String, Value>, ApiError> {
    ensure_object(settings)?;
    let Some(object) = settings.as_object_mut() else {
        return Err(ApiError::internal("Telegram UI settings are not writable."));
    };
    let keyboard = object
        .entry(REPLY_KEYBOARD_KEY)
        .or_insert_with(|| json!({}));
    if !keyboard.is_object() {
        *keyboard = json!({});
    }
    keyboard
        .as_object_mut()
        .ok_or_else(|| ApiError::internal("Telegram UI settings are not writable."))
}

fn parse_reply_keyboard_preferences(settings: &Value) -> TelegramReplyKeyboardPreferences {
    let keyboard = settings.get(REPLY_KEYBOARD_KEY).and_then(Value::as_object);
    let enabled = keyboard
        .and_then(|value| value.get("enabled"))
        .and_then(Value::as_object);
    let configured_order = keyboard
        .and_then(|value| value.get("order"))
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .filter(|key| reply_keyboard_option_by_key(key).is_some())
                .map(ToOwned::to_owned)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let mut ordered_keys = Vec::new();
    for key in configured_order {
        if !ordered_keys.contains(&key) {
            ordered_keys.push(key);
        }
    }
    for option in REPLY_KEYBOARD_OPTIONS {
        if !ordered_keys.iter().any(|key| key == option.key) {
            ordered_keys.push(option.key.to_string());
        }
    }

    TelegramReplyKeyboardPreferences {
        items: ordered_keys
            .into_iter()
            .filter_map(|key| {
                let option = reply_keyboard_option_by_key(&key)?;
                let mut item = default_reply_keyboard_item(option);
                item.enabled = enabled
                    .and_then(|enabled| enabled.get(option.key))
                    .and_then(Value::as_bool)
                    .unwrap_or(option.default_enabled);
                Some(item)
            })
            .collect(),
    }
}

fn reply_keyboard_option_by_key(key: &str) -> Option<&'static TelegramReplyKeyboardOption> {
    REPLY_KEYBOARD_OPTIONS
        .iter()
        .find(|option| option.key == key)
}

fn default_reply_keyboard_item(
    option: &TelegramReplyKeyboardOption,
) -> TelegramReplyKeyboardItemPreference {
    TelegramReplyKeyboardItemPreference {
        key: option.key.to_string(),
        callback_key: option.callback_key.to_string(),
        label: option.label.to_string(),
        enabled: option.default_enabled,
    }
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
            },
            "reply_keyboard": {
                "order": ["new_card", "settings", "strategies"],
                "enabled": {
                    "settings": false
                }
            }
        }));

        assert_eq!(preferences.page_size(PAGE_STRATEGIES), 25);
        assert_eq!(preferences.page_size(PAGE_BOT_TRADES), 1);
        assert_eq!(preferences.page_size(PAGE_AI_HISTORY), 10);
        assert_eq!(preferences.chart_theme, TelegramChartTheme::Light);
        assert!(preferences.cleanup.enabled_for(CLEANUP_INPUT_VALUES));
        assert!(preferences.cleanup.enabled_for(CLEANUP_AI_PROMPTS));
        assert!(!preferences.cleanup.enabled_for(CLEANUP_COMMANDS));
        assert_eq!(
            preferences.reply_keyboard.rows(),
            vec![
                vec![
                    "New Card".to_string(),
                    "Strategies".to_string(),
                    "Bots".to_string()
                ],
                vec!["Market".to_string(), "Stats".to_string()]
            ]
        );
        assert!(preferences
            .reply_keyboard
            .version_signature()
            .starts_with("new1.settings0.strat1"));
    }
}
