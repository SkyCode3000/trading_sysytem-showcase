use axum::{extract::State, http::StatusCode, Json};
use serde::Deserialize;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::user_repo::{UserProfileRecord, UserRepository};
use crate::state::AppState;
use crate::telegram_settings::{
    merge_telegram_settings, parse_telegram_settings, TelegramSettingsResponse,
};
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Deserialize)]
pub struct UpdateTelegramSettingsRequest {
    pub bot_token: Option<String>,
}

pub async fn get_telegram_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .unwrap_or_else(|| UserProfileRecord {
            user_id: auth.id,
            display_name: None,
            locale: None,
            timezone: None,
            theme_id: None,
            settings: serde_json::Value::Object(Default::default()),
        });

    Ok(Json(TelegramSettingsResponse::from_settings(
        parse_telegram_settings(&profile.settings),
        state.notification_service().telegram_available(),
    )))
}

pub async fn update_telegram_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateTelegramSettingsRequest>,
) -> Result<Json<TelegramSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = UserRepository::new(state.db().pool().clone());
    let profile = repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let current_settings = profile
        .map(|p| p.settings)
        .unwrap_or_else(|| serde_json::Value::Object(Default::default()));

    let mut telegram = parse_telegram_settings(&current_settings);
    if let Some(token) = req.bot_token {
        let trimmed = token.trim();
        telegram.bot_token = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }

    let merged = merge_telegram_settings(&current_settings, &telegram);
    repo.update_profile(auth.id, None, None, None, None, Some(merged))
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "Profile not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    Ok(Json(TelegramSettingsResponse::from_settings(
        telegram,
        state.notification_service().telegram_available(),
    )))
}
