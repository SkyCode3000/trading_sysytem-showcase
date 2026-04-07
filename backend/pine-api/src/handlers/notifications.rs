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

#[derive(Debug, Deserialize)]
pub struct UpdateNotificationSettingsRequest {
    pub in_app_enabled: Option<bool>,
    pub telegram_enabled: Option<bool>,
    pub telegram_chat_id: Option<String>,
    pub strategy_compile_enabled: Option<bool>,
    pub optimizer_enabled: Option<bool>,
    pub bot_status_enabled: Option<bool>,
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
    let (preferences, _) = load_preferences(&state, auth.id).await?;
    Ok(Json(NotificationSettingsResponse::from_preferences(
        preferences,
        state.notification_service().telegram_available(),
    )))
}

pub async fn update_notification_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateNotificationSettingsRequest>,
) -> Result<Json<NotificationSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let (mut preferences, current_settings) = load_preferences(&state, auth.id).await?;

    if let Some(value) = req.in_app_enabled {
        preferences.in_app_enabled = value;
    }
    if let Some(value) = req.telegram_enabled {
        preferences.telegram_enabled = value;
    }
    if let Some(value) = req.telegram_chat_id {
        let trimmed = value.trim();
        preferences.telegram_chat_id = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }
    if let Some(value) = req.strategy_compile_enabled {
        preferences.strategy_compile_enabled = value;
    }
    if let Some(value) = req.optimizer_enabled {
        preferences.optimizer_enabled = value;
    }
    if let Some(value) = req.bot_status_enabled {
        preferences.bot_status_enabled = value;
    }

    let merged = merge_notification_preferences(&current_settings, &preferences);
    let user_repo = UserRepository::new(state.db().pool().clone());
    user_repo
        .update_profile(auth.id, None, None, None, None, Some(merged))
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
        state.notification_service().telegram_available(),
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
    let (preferences, _) = load_preferences(&state, auth.id).await?;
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
        .send_test_telegram(&chat_id, auth.id)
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
