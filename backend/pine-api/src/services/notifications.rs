use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::notification_types::{
    merge_notification_preferences, parse_notification_preferences, NotificationPreferences,
    NotificationSettingsResponse, UserNotification,
};
use crate::repositories::notification_repo::{NotificationRecord, NotificationRepository};
use crate::repositories::user_repo::UserRepository;
use crate::services::delivery_routes::resolve_telegram_destinations_for_event;
use crate::services::query::bounded_limit;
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
pub struct UpdateNotificationFrequencyRequest {
    pub telegram_dedupe_window_seconds: Option<i32>,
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
    pub frequency: Option<UpdateNotificationFrequencyRequest>,
    pub groups: Option<UpdateNotificationGroupsRequest>,
    pub events: Option<UpdateNotificationEventsRequest>,
}

#[derive(Debug, Serialize)]
pub struct TelegramTestResponse {
    pub delivered: bool,
}

#[derive(Debug, Serialize)]
pub struct NotificationsResponse {
    pub notifications: Vec<UserNotification>,
    pub unread_count: i64,
}

#[derive(Debug, Serialize)]
pub struct NotificationMutationResponse {
    pub unread_count: i64,
}

pub async fn list(
    state: &AppState,
    user_id: Uuid,
    limit: Option<i64>,
) -> Result<NotificationsResponse, ApiError> {
    let repo = notification_repo(state);
    let limit = bounded_limit(limit, 50, 200);
    let notifications = repo
        .list_for_user(user_id, limit)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let unread_count = unread_count(&repo, user_id).await?;

    Ok(NotificationsResponse {
        notifications: notifications
            .into_iter()
            .map(notification_from_record)
            .collect(),
        unread_count,
    })
}

pub async fn mark_read(
    state: &AppState,
    user_id: Uuid,
    notification_id: Uuid,
) -> Result<NotificationMutationResponse, ApiError> {
    let repo = notification_repo(state);
    let updated = repo
        .mark_read(user_id, notification_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    if !updated {
        return Err(ApiError::not_found("Notification not found"));
    }

    Ok(NotificationMutationResponse {
        unread_count: unread_count(&repo, user_id).await?,
    })
}

pub async fn mark_all_read(
    state: &AppState,
    user_id: Uuid,
) -> Result<NotificationMutationResponse, ApiError> {
    notification_repo(state)
        .mark_all_read(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(NotificationMutationResponse { unread_count: 0 })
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
    apply_frequency_updates(&mut preferences, req.frequency)?;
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
    let destinations = resolve_telegram_destinations_for_event(
        state,
        user_id,
        &preferences,
        "manual_test",
        "info",
    )
    .await?;
    if destinations.is_empty() {
        return Err(ApiError::invalid_request(
            "Telegram delivery destination is not configured.",
        ));
    }

    for destination in destinations {
        state
            .notification_service()
            .send_test_telegram_destination(
                state.db().pool(),
                &settings,
                &destination.destination_type,
                &destination.destination_ref,
                user_id,
            )
            .await
            .map_err(ApiError::invalid_request)?;
    }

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

fn notification_repo(state: &AppState) -> NotificationRepository {
    NotificationRepository::new(state.db().pool().clone())
}

async fn unread_count(repo: &NotificationRepository, user_id: Uuid) -> Result<i64, ApiError> {
    repo.count_unread(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))
}

fn notification_from_record(record: NotificationRecord) -> UserNotification {
    UserNotification {
        id: record.id.to_string(),
        category: record.category,
        severity: record.severity,
        title: record.title,
        message: record.message,
        source_kind: record.source_kind,
        source_id: record.source_id,
        payload: record.payload,
        read_at: record.read_at.map(|value| value.timestamp_millis()),
        created_at: record.created_at.timestamp_millis(),
    }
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

fn apply_frequency_updates(
    preferences: &mut NotificationPreferences,
    frequency: Option<UpdateNotificationFrequencyRequest>,
) -> Result<(), ApiError> {
    let Some(frequency) = frequency else {
        return Ok(());
    };
    if let Some(value) = frequency.telegram_dedupe_window_seconds {
        if !(0..=86_400).contains(&value) {
            return Err(ApiError::invalid_request(
                "telegram_dedupe_window_seconds must be between 0 and 86400.",
            ));
        }
        preferences.telegram_dedupe_window_seconds = value;
    }
    Ok(())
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
