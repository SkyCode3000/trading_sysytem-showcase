use axum::{extract::State, http::StatusCode, Json};

use crate::auth::AuthUser;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::telegram as telegram_service;
use crate::state::AppState;

pub use crate::telegram_settings::TelegramSettingsResponse;
pub use telegram_service::{
    TelegramSetupCheckRequest, TelegramSetupResponse, UpdateTelegramSettingsRequest,
};

pub async fn get_telegram_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::get_settings(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_telegram_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateTelegramSettingsRequest>,
) -> Result<Json<TelegramSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::update_settings(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn get_telegram_setup_status(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramSetupResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::setup_status(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn check_telegram_setup(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramSetupCheckRequest>,
) -> Result<Json<TelegramSetupResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::check_setup(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
