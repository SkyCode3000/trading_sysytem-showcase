use serde::Serialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::telegram_control_user_settings_repo::{
    empty_telegram_control_user_settings, TelegramControlUserSettingsRepository,
};
use crate::state::AppState;

use super::types::{TelegramControlInboundKind, TelegramControlInboundPreviewResponse};

const DISPLAY_MODES_KEY: &str = "display_modes";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(crate) enum TelegramDisplayMode {
    Card,
    Messages,
    Smart,
}

impl TelegramDisplayMode {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Card => "card",
            Self::Messages => "messages",
            Self::Smart => "smart",
        }
    }

    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Card => "Card",
            Self::Messages => "Messages",
            Self::Smart => "Smart",
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "card" | "cards" | "panel" => Some(Self::Card),
            "message" | "messages" | "chat" | "thread" => Some(Self::Messages),
            "smart" | "auto" => Some(Self::Smart),
            _ => None,
        }
    }

    pub(crate) fn next(self) -> Self {
        match self {
            Self::Card => Self::Messages,
            Self::Messages => Self::Smart,
            Self::Smart => Self::Card,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct TelegramDisplayPreferences {
    pub(crate) default_mode: TelegramDisplayMode,
    pub(crate) strategy: TelegramDisplayMode,
    pub(crate) bot: TelegramDisplayMode,
    pub(crate) market: TelegramDisplayMode,
    pub(crate) settings: TelegramDisplayMode,
    pub(crate) stats: TelegramDisplayMode,
    pub(crate) ai: TelegramDisplayMode,
    pub(crate) notifications: TelegramDisplayMode,
}

impl Default for TelegramDisplayPreferences {
    fn default() -> Self {
        Self {
            default_mode: TelegramDisplayMode::Smart,
            strategy: TelegramDisplayMode::Card,
            bot: TelegramDisplayMode::Card,
            market: TelegramDisplayMode::Card,
            settings: TelegramDisplayMode::Card,
            stats: TelegramDisplayMode::Card,
            ai: TelegramDisplayMode::Messages,
            notifications: TelegramDisplayMode::Messages,
        }
    }
}

impl TelegramDisplayPreferences {
    pub(crate) fn mode_for_screen(&self, screen: &str) -> TelegramDisplayMode {
        match normalize_display_screen(screen).unwrap_or("default") {
            "strategy" => self.strategy,
            "bot" => self.bot,
            "market" => self.market,
            "settings" => self.settings,
            "stats" => self.stats,
            "ai" => self.ai,
            "notifications" => self.notifications,
            _ => self.default_mode,
        }
    }
}

pub(crate) const DISPLAY_SCREEN_OPTIONS: &[(&str, &str)] = &[
    ("strategy", "Strategy"),
    ("bot", "Bot"),
    ("market", "Market"),
    ("stats", "Stats"),
    ("ai", "AI/history"),
];

pub(crate) async fn load_display_preferences(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<TelegramDisplayPreferences, ApiError> {
    let settings = TelegramControlUserSettingsRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings);
    Ok(parse_display_preferences(&settings))
}

pub(crate) async fn save_display_mode(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    screen: &str,
    mode: TelegramDisplayMode,
) -> Result<TelegramDisplayPreferences, ApiError> {
    let Some(screen) = normalize_display_screen(screen) else {
        return Err(ApiError::invalid_request(
            "Unknown Telegram display screen.",
        ));
    };
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut settings = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings);
    if !settings.is_object() {
        settings = json!({});
    }
    let Some(root) = settings.as_object_mut() else {
        return Err(ApiError::internal(
            "Telegram display settings are not writable.",
        ));
    };
    let display_modes = root.entry(DISPLAY_MODES_KEY).or_insert_with(|| json!({}));
    if !display_modes.is_object() {
        *display_modes = json!({});
    }
    let Some(display_modes) = display_modes.as_object_mut() else {
        return Err(ApiError::internal(
            "Telegram display settings are not writable.",
        ));
    };
    if screen == "default" {
        display_modes.insert("default".to_string(), json!(mode.as_str()));
    } else {
        let screens = display_modes.entry("screens").or_insert_with(|| json!({}));
        if !screens.is_object() {
            *screens = json!({});
        }
        if let Some(screens) = screens.as_object_mut() {
            screens.insert(screen.to_string(), json!(mode.as_str()));
        }
    }
    repo.upsert(user_id, chat_id, settings.clone())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(parse_display_preferences(&settings))
}

pub(crate) fn normalize_display_screen(screen: &str) -> Option<&'static str> {
    match screen.trim().to_ascii_lowercase().as_str() {
        "default" | "all" => Some("default"),
        "strategy" | "strategies" | "chart" | "params" | "trades" => Some("strategy"),
        "bot" | "bots" | "fills" => Some("bot"),
        "market" | "price" | "quote" => Some("market"),
        "settings" | "preferences" => Some("settings"),
        "stats" | "status" => Some("stats"),
        "ai" | "history" | "ai_history" | "chat" => Some("ai"),
        "notifications" | "alerts" => Some("notifications"),
        _ => None,
    }
}

pub(crate) fn display_screen_label(screen: &str) -> &'static str {
    match normalize_display_screen(screen).unwrap_or("default") {
        "strategy" => "Strategy",
        "bot" => "Bot",
        "market" => "Market",
        "settings" => "Settings",
        "stats" => "Stats",
        "ai" => "AI/history",
        "notifications" => "Notifications",
        _ => "Default",
    }
}

pub(crate) fn display_screen_for_command(command: Option<&str>) -> &'static str {
    match command.unwrap_or_default() {
        "strategies" | "status" | "chart" | "chart_market" | "params" | "params_edit"
        | "params_options" | "trades" | "optimizer" | "explain" | "scan_status" | "scan_run" => {
            "strategy"
        }
        "bots"
        | "bot_status"
        | "bot_details"
        | "bot_chart"
        | "bot_start"
        | "bot_stop"
        | "bot_params"
        | "bot_trades"
        | "bot_create_strategies"
        | "bot_create_params"
        | "bot_create" => "bot",
        "market_chart" | "price" | "quote" | "ticker" | "symbol_search" => "market",
        "chart_market_settings"
        | "settings_about"
        | "chart_market_pairs"
        | "chart_market_edit"
        | "chart_market_timeframes"
        | "display_settings"
        | "pagination_settings"
        | "chart_theme_settings"
        | "cleanup_settings"
        | "keyboard_settings"
        | "keyboard_button_edit"
        | "keyboard_add_sources"
        | "keyboard_source_categories"
        | "keyboard_source_base"
        | "keyboard_source_strategy"
        | "keyboard_source_bot"
        | "keyboard_source_pair"
        | "keyboard_source_timeframe"
        | "keyboard_source_tab"
        | "icon_settings"
        | "icon_picker"
        | "time_settings"
        | "language_settings"
        | "number_format_settings"
        | "percent_settings"
        | "units_settings"
        | "voice_settings"
        | "ai_preferences"
        | "notification_settings" => "settings",
        "stats" | "stats_root" => "stats",
        "ai_history" => "ai",
        _ => "default",
    }
}

pub(crate) fn force_new_message_for_preview(
    preferences: &TelegramDisplayPreferences,
    preview: &TelegramControlInboundPreviewResponse,
) -> bool {
    let screen = if preview.command.is_none() && preview.ai.is_some() {
        "ai"
    } else {
        display_screen_for_command(
            preview
                .command
                .as_ref()
                .map(|command| command.command.as_str()),
        )
    };
    if screen == "settings" {
        return false;
    }
    match preferences.mode_for_screen(screen) {
        TelegramDisplayMode::Messages => true,
        TelegramDisplayMode::Card => false,
        TelegramDisplayMode::Smart => smart_mode_uses_message(screen, preview),
    }
}

fn parse_display_preferences(settings: &Value) -> TelegramDisplayPreferences {
    let defaults = TelegramDisplayPreferences::default();
    let Some(display_modes) = settings.get(DISPLAY_MODES_KEY).and_then(Value::as_object) else {
        return defaults;
    };
    let screens = display_modes.get("screens").and_then(Value::as_object);
    TelegramDisplayPreferences {
        default_mode: mode_from_value(display_modes.get("default"))
            .unwrap_or(defaults.default_mode),
        strategy: mode_from_screen(screens, "strategy").unwrap_or(defaults.strategy),
        bot: mode_from_screen(screens, "bot").unwrap_or(defaults.bot),
        market: mode_from_screen(screens, "market").unwrap_or(defaults.market),
        settings: mode_from_screen(screens, "settings").unwrap_or(defaults.settings),
        stats: mode_from_screen(screens, "stats").unwrap_or(defaults.stats),
        ai: mode_from_screen(screens, "ai").unwrap_or(defaults.ai),
        notifications: mode_from_screen(screens, "notifications").unwrap_or(defaults.notifications),
    }
}

fn mode_from_screen(
    screens: Option<&serde_json::Map<String, Value>>,
    screen: &str,
) -> Option<TelegramDisplayMode> {
    mode_from_value(screens.and_then(|screens| screens.get(screen)))
}

fn mode_from_value(value: Option<&Value>) -> Option<TelegramDisplayMode> {
    value
        .and_then(Value::as_str)
        .and_then(TelegramDisplayMode::parse)
}

fn smart_mode_uses_message(screen: &str, preview: &TelegramControlInboundPreviewResponse) -> bool {
    if screen == "ai" {
        return true;
    }
    preview.command.is_none()
        && preview.ai.is_some()
        && !matches!(preview.kind, TelegramControlInboundKind::Callback)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::services::telegram_control_commands::TelegramControlCommandPreview;

    use super::*;

    fn command_preview(command: &str) -> TelegramControlInboundPreviewResponse {
        TelegramControlInboundPreviewResponse {
            update_id: 1,
            chat_id: Some("42".to_string()),
            message_id: Some(7),
            kind: TelegramControlInboundKind::Callback,
            text: None,
            reply_text: None,
            command: Some(TelegramControlCommandPreview {
                command: command.to_string(),
                status: "succeeded".to_string(),
                capability_id: None,
                params: json!({}),
                reply_text: String::new(),
                buttons: Vec::new(),
                photo: None,
                ops: None,
            }),
            ai: None,
            voice: None,
        }
    }

    #[test]
    fn settings_screens_are_forced_to_card_mode() {
        let preferences = TelegramDisplayPreferences {
            settings: TelegramDisplayMode::Messages,
            notifications: TelegramDisplayMode::Messages,
            ..TelegramDisplayPreferences::default()
        };

        assert_eq!(
            display_screen_for_command(Some("notification_settings")),
            "settings"
        );
        assert_eq!(
            display_screen_for_command(Some("ai_preferences")),
            "settings"
        );
        assert!(!force_new_message_for_preview(
            &preferences,
            &command_preview("notification_settings")
        ));
        assert!(!force_new_message_for_preview(
            &preferences,
            &command_preview("ai_preferences")
        ));
    }
}
