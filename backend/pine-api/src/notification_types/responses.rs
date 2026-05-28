use serde::{Deserialize, Serialize};

use super::preferences::NotificationPreferences;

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
    pub script_compile_enabled: bool,
    pub optimizer_enabled: bool,
    pub bot_status_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationFrequencySettingsResponse {
    pub telegram_dedupe_window_seconds: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationEventSettingsResponse {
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationSettingsResponse {
    pub channels: NotificationChannelSettingsResponse,
    pub frequency: NotificationFrequencySettingsResponse,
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
            frequency: NotificationFrequencySettingsResponse {
                telegram_dedupe_window_seconds: preferences.telegram_dedupe_window_seconds,
            },
            groups: NotificationGroupSettingsResponse {
                script_compile_enabled: preferences.script_compile_enabled,
                optimizer_enabled: preferences.optimizer_enabled,
                bot_status_enabled: preferences.bot_status_enabled,
            },
            events: NotificationEventSettingsResponse {
                script_compile_queued_enabled: preferences.script_compile_queued_enabled,
                script_compile_started_enabled: preferences.script_compile_started_enabled,
                script_compile_completed_enabled: preferences.script_compile_completed_enabled,
                script_compile_failed_enabled: preferences.script_compile_failed_enabled,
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
