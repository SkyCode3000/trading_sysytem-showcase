use super::*;
use crate::services::ai as ai_service;

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<MessagesListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    ai_service::list_messages(&state, auth.id, conv_id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn add_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<AddMessageRequest>,
) -> Result<Json<MessageResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    ai_service::add_message(&state, auth.id, conv_id, req)
        .await
        .map(Json)
        .map_err(error_response)
}
