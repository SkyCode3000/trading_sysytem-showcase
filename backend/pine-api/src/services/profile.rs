use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct ProfileResponse {
    pub id: String,
    pub email: Option<String>,
    pub login_name: Option<String>,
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

pub async fn get_profile(state: &AppState, user_id: Uuid) -> Result<ProfileResponse, ApiError> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let user = user_repo
        .get_by_id(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("User not found"))?;
    let profile = user_repo
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    Ok(ProfileResponse {
        id: user.id.to_string(),
        email: user.email,
        login_name: user.login_name,
        display_name: profile.display_name,
        locale: profile.locale,
        timezone: profile.timezone,
        theme_id: profile.theme_id,
        settings: profile.settings,
    })
}

pub async fn update_profile(
    state: &AppState,
    user_id: Uuid,
    req: UpdateProfileRequest,
) -> Result<ProfileResponse, ApiError> {
    let user_repo = UserRepository::new(state.db().pool().clone());
    let updated = user_repo
        .update_profile(
            user_id,
            req.display_name,
            req.locale,
            req.timezone,
            req.theme_id,
            req.settings,
        )
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Profile not found"))?;

    let user = user_repo
        .get_by_id(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("User not found"))?;

    Ok(ProfileResponse {
        id: user.id.to_string(),
        email: user.email,
        login_name: user.login_name,
        display_name: updated.display_name,
        locale: updated.locale,
        timezone: updated.timezone,
        theme_id: updated.theme_id,
        settings: updated.settings,
    })
}
