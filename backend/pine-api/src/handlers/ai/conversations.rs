use super::*;
use crate::services::ai as ai_service;

pub async fn list_conversations(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<ConversationsListResponse>, (StatusCode, Json<ErrorResponse>)> {
    ai_service::list_conversations(&state, auth.id)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn create_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateConversationRequest>,
) -> Result<Json<ConversationResponse>, (StatusCode, Json<ErrorResponse>)> {
    ai_service::create_conversation(&state, auth.id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn update_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateConversationRequest>,
) -> Result<Json<ConversationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    ai_service::update_conversation(&state, auth.id, conv_id, req)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn delete_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    ai_service::delete_conversation(&state, auth.id, conv_id)
        .await
        .map_err(error_response)?;
    Ok(StatusCode::NO_CONTENT)
}
