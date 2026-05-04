use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::notification_types::{
    merge_notification_preferences, parse_notification_preferences, NotificationPreferences,
    NotificationSettingsResponse,
};
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationChannelsRequest {
    pub in_app_enabled: Option<bool>,
    pub telegram_enabled: Option<bool>,
    pub telegram_chat_id: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationGroupsRequest {
    pub script_compile_enabled: Option<bool>,
    pub optimizer_enabled: Option<bool>,
    pub bot_status_enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationEventsRequest {
    pub script_compile_queued_enabled: Option<bool>,
    pub script_compile_started_enabled: Option<bool>,
    pub script_compile_completed_enabled: Option<bool>,
    pub script_compile_failed_enabled: Option<bool>,
    pub optimizer_queued_enabled: Option<bool>,
    pub optimizer_started_enabled: Option<bool>,
    pub optimizer_canceling_enabled: Option<bool>,
    pub optimizer_completed_enabled: Option<bool>,
    pub optimizer_failed_enabled: Option<bool>,
    pub optimizer_canceled_enabled: Option<bool>,
    pub bot_running_enabled: Option<bool>,
    pub bot_stopped_enabled: Option<bool>,
    pub bot_error_enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationSettingsRequest {
    pub channels: Option<UpdateNotificationChannelsRequest>,
    pub groups: Option<UpdateNotificationGroupsRequest>,
    pub events: Option<UpdateNotificationEventsRequest>,
}

#[derive(Debug, Serialize)]
pub struct TelegramTestResponse {
    pub delivered: bool,
}

pub async fn get_settings(
    state: &AppState,
    user_id: Uuid,
) -> Result<NotificationSettingsResponse, ApiError> {
    let (preferences, settings) = load_preferences(state, user_id).await?;
    Ok(settings_response(state, preferences, &settings))
}

pub async fn update_settings(
    state: &AppState,
    user_id: Uuid,
    req: UpdateNotificationSettingsRequest,
) -> Result<NotificationSettingsResponse, ApiError> {
    let (mut preferences, current_settings) = load_preferences(state, user_id).await?;
    apply_channel_updates(&mut preferences, req.channels);
    apply_group_updates(&mut preferences, req.groups);
    apply_event_updates(&mut preferences, req.events);

    let merged = merge_notification_preferences(&current_settings, &preferences);
    let user_repo = UserRepository::new(state.db().pool().clone());
    user_repo
        .update_profile(user_id, None, None, None, None, Some(merged.clone()))
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    Ok(settings_response(state, preferences, &merged))
}

pub async fn send_test_telegram(
    state: &AppState,
    user_id: Uuid,
) -> Result<TelegramTestResponse, ApiError> {
    let (preferences, settings) = load_preferences(state, user_id).await?;
    let chat_id = preferences
        .telegram_chat_id
        .ok_or_else(|| ApiError::invalid_request("Telegram chat id is not configured."))?;

    state
        .notification_service()
        .send_test_telegram(&settings, &chat_id, user_id)
        .await
        .map_err(ApiError::invalid_request)?;

    Ok(TelegramTestResponse { delivered: true })
}

async fn load_preferences(
    state: &AppState,
    user_id: Uuid,
) -> Result<(NotificationPreferences, Value), ApiError> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;
    let settings = profile.settings;
    let preferences = parse_notification_preferences(&settings);
    Ok((preferences, settings))
}

fn settings_response(
    state: &AppState,
    preferences: NotificationPreferences,
    settings: &Value,
) -> NotificationSettingsResponse {
    NotificationSettingsResponse::from_preferences(
        preferences,
        state
            .notification_service()
            .telegram_available_for_settings(settings),
        state
            .notification_service()
            .telegram_source_for_settings(settings),
    )
}

fn apply_channel_updates(
    preferences: &mut NotificationPreferences,
    channels: Option<UpdateNotificationChannelsRequest>,
) {
    let Some(channels) = channels else {
        return;
    };
    if let Some(value) = channels.in_app_enabled {
        preferences.in_app_enabled = value;
    }
    if let Some(value) = channels.telegram_enabled {
        preferences.telegram_enabled = value;
    }
    if let Some(value) = channels.telegram_chat_id {
        let trimmed = value.trim();
        preferences.telegram_chat_id = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }
}

fn apply_group_updates(
    preferences: &mut NotificationPreferences,
    groups: Option<UpdateNotificationGroupsRequest>,
) {
    let Some(groups) = groups else {
        return;
    };
    if let Some(value) = groups.script_compile_enabled {
        preferences.script_compile_enabled = value;
    }
    if let Some(value) = groups.optimizer_enabled {
        preferences.optimizer_enabled = value;
    }
    if let Some(value) = groups.bot_status_enabled {
        preferences.bot_status_enabled = value;
    }
}

fn apply_event_updates(
    preferences: &mut NotificationPreferences,
    events: Option<UpdateNotificationEventsRequest>,
) {
    let Some(events) = events else {
        return;
    };
    if let Some(value) = events.script_compile_queued_enabled {
        preferences.script_compile_queued_enabled = value;
    }
    if let Some(value) = events.script_compile_started_enabled {
        preferences.script_compile_started_enabled = value;
    }
    if let Some(value) = events.script_compile_completed_enabled {
        preferences.script_compile_completed_enabled = value;
    }
    if let Some(value) = events.script_compile_failed_enabled {
        preferences.script_compile_failed_enabled = value;
    }
    if let Some(value) = events.optimizer_queued_enabled {
        preferences.optimizer_queued_enabled = value;
    }
    if let Some(value) = events.optimizer_started_enabled {
        preferences.optimizer_started_enabled = value;
    }
    if let Some(value) = events.optimizer_canceling_enabled {
        preferences.optimizer_canceling_enabled = value;
    }
    if let Some(value) = events.optimizer_completed_enabled {
        preferences.optimizer_completed_enabled = value;
    }
    if let Some(value) = events.optimizer_failed_enabled {
        preferences.optimizer_failed_enabled = value;
    }
    if let Some(value) = events.optimizer_canceled_enabled {
        preferences.optimizer_canceled_enabled = value;
    }
    if let Some(value) = events.bot_running_enabled {
        preferences.bot_running_enabled = value;
    }
    if let Some(value) = events.bot_stopped_enabled {
        preferences.bot_stopped_enabled = value;
    }
    if let Some(value) = events.bot_error_enabled {
        preferences.bot_error_enabled = value;
    }
}
