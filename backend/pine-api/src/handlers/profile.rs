//! Profile handlers

use axum::{extract::State, http::StatusCode, Json};

use crate::auth::AuthUser;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::profile as profile_service;
use crate::state::AppState;

pub use profile_service::{ProfileResponse, UpdateProfileRequest};

pub async fn get_profile(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<ProfileResponse>, (StatusCode, Json<ErrorResponse>)> {
    profile_service::get_profile(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_profile(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateProfileRequest>,
) -> Result<Json<ProfileResponse>, (StatusCode, Json<ErrorResponse>)> {
    profile_service::update_profile(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
