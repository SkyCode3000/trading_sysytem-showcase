use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::notification_types::{
    merge_notification_preferences, parse_notification_preferences, NotificationPreferences,
    NotificationSettingsResponse, UserNotification,
};
use crate::repositories::notification_repo::NotificationRepository;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct NotificationsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct NotificationsResponse {
    pub notifications: Vec<UserNotification>,
    pub unread_count: i64,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationChannelsRequest {
    pub in_app_enabled: Option<bool>,
    pub telegram_enabled: Option<bool>,
    pub telegram_chat_id: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationGroupsRequest {
    pub strategy_compile_enabled: Option<bool>,
    pub optimizer_enabled: Option<bool>,
    pub bot_status_enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationEventsRequest {
    pub strategy_compile_queued_enabled: Option<bool>,
    pub strategy_compile_started_enabled: Option<bool>,
    pub strategy_compile_completed_enabled: Option<bool>,
    pub strategy_compile_failed_enabled: Option<bool>,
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
pub struct NotificationMutationResponse {
    pub unread_count: i64,
}

#[derive(Debug, Serialize)]
pub struct TelegramTestResponse {
    pub delivered: bool,
}

pub async fn list_notifications(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<NotificationsQuery>,
) -> Result<Json<NotificationsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = NotificationRepository::new(state.db().pool().clone());
    let limit = query.limit.unwrap_or(50).clamp(1, 200);
    let notifications = repo
        .list_for_user(auth.id, limit)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    let unread_count = repo
        .count_unread(auth.id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;

    Ok(Json(NotificationsResponse {
        notifications: notifications
            .into_iter()
            .map(notification_from_record)
            .collect(),
        unread_count,
    }))
}

pub async fn get_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (preferences, settings) = load_preferences(&state, auth.id).await?;
    Ok(Json(NotificationSettingsResponse::from_preferences(
        preferences,
        state
            .notification_service()
            .telegram_available_for_settings(&settings),
        state
            .notification_service()
            .telegram_source_for_settings(&settings),
    )))
}

pub async fn update_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateNotificationSettingsRequest>,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (mut preferences, current_settings) = load_preferences(&state, auth.id).await?;

    if let Some(channels) = req.channels {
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

    if let Some(groups) = req.groups {
        if let Some(value) = groups.strategy_compile_enabled {
            preferences.strategy_compile_enabled = value;
        }
        if let Some(value) = groups.optimizer_enabled {
            preferences.optimizer_enabled = value;
        }
        if let Some(value) = groups.bot_status_enabled {
            preferences.bot_status_enabled = value;
        }
    }

    if let Some(events) = req.events {
        if let Some(value) = events.strategy_compile_queued_enabled {
            preferences.strategy_compile_queued_enabled = value;
        }
        if let Some(value) = events.strategy_compile_started_enabled {
            preferences.strategy_compile_started_enabled = value;
        }
        if let Some(value) = events.strategy_compile_completed_enabled {
            preferences.strategy_compile_completed_enabled = value;
        }
        if let Some(value) = events.strategy_compile_failed_enabled {
            preferences.strategy_compile_failed_enabled = value;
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

    let merged = merge_notification_preferences(&current_settings, &preferences);
    let user_repo = UserRepository::new(state.db().pool().clone());
    user_repo
        .update_profile(auth.id, None, None, None, None, Some(merged.clone()))
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Profile not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    Ok(Json(NotificationSettingsResponse::from_preferences(
        preferences,
        state
            .notification_service()
            .telegram_available_for_settings(&merged),
        state
            .notification_service()
            .telegram_source_for_settings(&merged),
    )))
}

pub async fn mark_notification_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<NotificationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let notification_id = Uuid::parse_str(&id).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid notification id".to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let repo = NotificationRepository::new(state.db().pool().clone());
    let updated = repo
        .mark_read(auth.id, notification_id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    if !updated {
        return Err(error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            "Notification not found".to_string(),
            ErrorMetadata::default(),
        ));
    }
    let unread_count = repo
        .count_unread(auth.id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    Ok(Json(NotificationMutationResponse { unread_count }))
}

pub async fn mark_all_notifications_read(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<NotificationMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = NotificationRepository::new(state.db().pool().clone());
    repo.mark_all_read(auth.id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?;
    Ok(Json(NotificationMutationResponse { unread_count: 0 }))
}

pub async fn send_test_telegram_notification(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramTestResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (preferences, settings) = load_preferences(&state, auth.id).await?;
    let chat_id = preferences.telegram_chat_id.ok_or_else(|| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Telegram chat id is not configured.".to_string(),
            ErrorMetadata::default(),
        )
    })?;

    state
        .notification_service()
        .send_test_telegram(&settings, &chat_id, auth.id)
        .await
        .map_err(|message| {
            error_response_with_code(
                StatusCode::BAD_REQUEST,
                ErrorCode::ApiInvalidRequest,
                message,
                ErrorMetadata::default(),
            )
        })?;

    Ok(Json(TelegramTestResponse { delivered: true }))
}

async fn load_preferences(
    state: &AppState,
    user_id: Uuid,
) -> Result<(NotificationPreferences, Value), (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(user_id)
        .await
        .map_err(|err| error_response(ApiError::internal(err.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Profile not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    let settings = profile.settings;
    let preferences = parse_notification_preferences(&settings);
    Ok((preferences, settings))
}

fn notification_from_record(
    record: crate::repositories::notification_repo::NotificationRecord,
) -> UserNotification {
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
