use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    http::StatusCode,
    Json,
};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::services::telegram as telegram_service;
use crate::services::telegram_control as telegram_control_service;
use crate::services::telegram_message_templates as telegram_message_template_service;
use crate::services::telegram_signal_cards as telegram_signal_card_service;
use crate::services::telegram_signal_lifecycle as telegram_signal_lifecycle_service;
use crate::state::AppState;

pub use crate::telegram_settings::TelegramSettingsResponse;
pub use telegram_control_service::{
    ClearTelegramControlContextRequest, ClearTelegramControlContextResponse,
    TelegramControlAiPreviewRequest, TelegramControlAiPreviewResponse, TelegramControlAiRunsQuery,
    TelegramControlAiRunsResponse, TelegramControlInboundEventResponse,
    TelegramControlInboundEventsQuery, TelegramControlInboundEventsResponse,
    TelegramControlInboundPreviewRequest, TelegramControlInboundPreviewResponse,
    TelegramControlSettingsResponse, TelegramControlUpdate, TelegramControlWebhookResponse,
    UpdateTelegramControlSettingsRequest,
};
pub use telegram_message_template_service::{
    CreateTelegramMessageTemplateRequest, TelegramMessageTemplateMutationResponse,
    TelegramMessageTemplatePreviewRequest, TelegramMessageTemplatePreviewResponse,
    TelegramMessageTemplateTestSendRequest, TelegramMessageTemplateTestSendResponse,
    TelegramMessageTemplatesQuery, TelegramMessageTemplatesResponse,
    UpdateTelegramMessageTemplateRequest,
};
pub use telegram_service::{
    AdminTelegramSettingsResponse, TelegramBotLinkRequest, TelegramBotLinkResponse,
    TelegramSetupCheckRequest, TelegramSetupResponse, UpdateAdminTelegramSettingsRequest,
    UpdateTelegramSettingsRequest,
};
pub use telegram_signal_card_service::{
    TelegramSignalCardPreviewResponse, TelegramSignalCardRequest, TelegramSignalCardSendResponse,
};
pub use telegram_signal_lifecycle_service::{
    TelegramSignalLifecycleUpdateRequest, TelegramSignalLifecycleUpdateResponse,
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

pub async fn get_admin_telegram_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AdminTelegramSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::TELEGRAM_READ)
        .map_err(error_response)?;
    telegram_service::get_admin_settings(&state)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_admin_telegram_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateAdminTelegramSettingsRequest>,
) -> Result<Json<AdminTelegramSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::TELEGRAM_MANAGE)
        .map_err(error_response)?;
    telegram_service::update_admin_settings(&state, auth.id, req)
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

pub async fn get_telegram_bot_link(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramBotLinkResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::bot_link_status(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn refresh_telegram_bot_link(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramBotLinkRequest>,
) -> Result<Json<TelegramBotLinkResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::refresh_bot_link(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn complete_telegram_bot_link(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramBotLinkRequest>,
) -> Result<Json<TelegramBotLinkResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_service::complete_bot_link(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn preview_telegram_control_ai(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramControlAiPreviewRequest>,
) -> Result<Json<TelegramControlAiPreviewResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::preview_ai(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn list_telegram_control_ai_runs(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<TelegramControlAiRunsQuery>,
) -> Result<Json<TelegramControlAiRunsResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::list_ai_runs(&state, auth.id, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn get_telegram_control_settings(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<TelegramControlSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::get_control_settings(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_telegram_control_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateTelegramControlSettingsRequest>,
) -> Result<Json<TelegramControlSettingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::update_control_settings(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn clear_telegram_control_context(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ClearTelegramControlContextRequest>,
) -> Result<Json<ClearTelegramControlContextResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::clear_control_context(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn preview_telegram_control_inbound(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramControlInboundPreviewRequest>,
) -> Result<Json<TelegramControlInboundPreviewResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::preview_inbound_update(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn list_telegram_control_inbound_events(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<TelegramControlInboundEventsQuery>,
) -> Result<Json<TelegramControlInboundEventsResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::list_inbound_events(&state, auth.id, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn get_telegram_control_inbound_event(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(event_id): Path<Uuid>,
) -> Result<Json<TelegramControlInboundEventResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_control_service::get_inbound_event(&state, auth.id, event_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn telegram_control_webhook(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(update): Json<TelegramControlUpdate>,
) -> Result<Json<TelegramControlWebhookResponse>, (StatusCode, Json<ErrorResponse>)> {
    let secret = headers
        .get("x-telegram-bot-api-secret-token")
        .and_then(|value| value.to_str().ok());
    telegram_control_service::handle_webhook_update(&state, secret, update)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn list_telegram_message_templates(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<TelegramMessageTemplatesQuery>,
) -> Result<Json<TelegramMessageTemplatesResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_message_template_service::list(&state, auth.id, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn create_telegram_message_template(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateTelegramMessageTemplateRequest>,
) -> Result<Json<TelegramMessageTemplateMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_message_template_service::create(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_telegram_message_template(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(template_id): Path<Uuid>,
    Json(req): Json<UpdateTelegramMessageTemplateRequest>,
) -> Result<Json<TelegramMessageTemplateMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_message_template_service::update(&state, auth.id, template_id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn delete_telegram_message_template(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(template_id): Path<Uuid>,
) -> Result<StatusCode, (StatusCode, Json<ErrorResponse>)> {
    telegram_message_template_service::delete(&state, auth.id, template_id)
        .await
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(error_response)
}

pub async fn preview_telegram_message_template(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramMessageTemplatePreviewRequest>,
) -> Result<Json<TelegramMessageTemplatePreviewResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_message_template_service::preview(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn send_telegram_message_template_test(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramMessageTemplateTestSendRequest>,
) -> Result<Json<TelegramMessageTemplateTestSendResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_message_template_service::send_test_preview(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn preview_telegram_signal_card(
    Json(req): Json<TelegramSignalCardRequest>,
) -> Result<Json<TelegramSignalCardPreviewResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_signal_card_service::preview_signal_card(req)
        .map(Json)
        .map_err(error_response)
}

pub async fn send_telegram_signal_card(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramSignalCardRequest>,
) -> Result<Json<TelegramSignalCardSendResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_signal_card_service::send_signal_card(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_telegram_signal_lifecycle(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<TelegramSignalLifecycleUpdateRequest>,
) -> Result<Json<TelegramSignalLifecycleUpdateResponse>, (StatusCode, Json<ErrorResponse>)> {
    telegram_signal_lifecycle_service::update_signal_lifecycle(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
