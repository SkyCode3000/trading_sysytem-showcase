//! Profile handlers

use axum::{
    extract::State,
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

#[derive(Debug, Serialize)]
pub struct ProfileResponse {
    pub id: String,
    pub email: String,
    pub display_name: Option<String>,
    pub locale: Option<String>,
    pub timezone: Option<String>,
    pub theme_id: Option<String>,
    pub settings: serde_json::Value,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProfileRequest {
    pub display_name: Option<String>,
    pub locale: Option<String>,
    pub timezone: Option<String>,
    pub theme_id: Option<String>,
    pub settings: Option<serde_json::Value>,
}

pub async fn get_profile(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<ProfileResponse>, (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let user = user_repo
        .get_by_id(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "User not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;
    let profile = user_repo
        .get_profile(auth.id)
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

    Ok(Json(ProfileResponse {
        id: user.id.to_string(),
        email: user.email,
        display_name: profile.display_name,
        locale: profile.locale,
        timezone: profile.timezone,
        theme_id: profile.theme_id,
        settings: profile.settings,
    }))
}

pub async fn update_profile(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateProfileRequest>,
) -> Result<Json<ProfileResponse>, (StatusCode, Json<ErrorResponse>)> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let updated = user_repo
        .update_profile(
            auth.id,
            req.display_name,
            req.locale,
            req.timezone,
            req.theme_id,
            req.settings,
        )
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

    let user = user_repo
        .get_by_id(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| {
            error_response_with_code(
                StatusCode::NOT_FOUND,
                ErrorCode::ApiInvalidRequest,
                "User not found".to_string(),
                ErrorMetadata::default(),
            )
        })?;

    Ok(Json(ProfileResponse {
        id: user.id.to_string(),
        email: user.email,
        display_name: updated.display_name,
        locale: updated.locale,
        timezone: updated.timezone,
        theme_id: updated.theme_id,
        settings: updated.settings,
    }))
}
