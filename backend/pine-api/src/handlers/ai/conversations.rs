use super::*;

#[derive(Debug, Serialize)]
pub struct ConversationResponse {
    pub id: String,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct ConversationsListResponse {
    pub conversations: Vec<ConversationResponse>,
}

#[derive(Debug, Deserialize)]
pub struct CreateConversationRequest {
    #[serde(default = "default_title")]
    pub title: String,
}

fn default_title() -> String {
    "New conversation".to_string()
}

#[derive(Debug, Deserialize)]
pub struct UpdateConversationRequest {
    pub title: String,
}

pub async fn list_conversations(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<ConversationsListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = AiRepository::new(state.db().pool().clone());
    let rows = repo
        .list_conversations(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(ConversationsListResponse {
        conversations: rows
            .into_iter()
            .map(|r| ConversationResponse {
                id: r.id.to_string(),
                title: r.title,
                created_at: r.created_at.timestamp_millis(),
                updated_at: r.updated_at.timestamp_millis(),
            })
            .collect(),
    }))
}

pub async fn create_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateConversationRequest>,
) -> Result<Json<ConversationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let repo = AiRepository::new(state.db().pool().clone());
    let row = repo
        .create_conversation(auth.id, &req.title)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(ConversationResponse {
        id: row.id.to_string(),
        title: row.title,
        created_at: row.created_at.timestamp_millis(),
        updated_at: row.updated_at.timestamp_millis(),
    }))
}

pub async fn update_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateConversationRequest>,
) -> Result<Json<ConversationResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    let row = repo
        .update_conversation_title(auth.id, conv_id, &req.title)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Conversation not found"))?;

    Ok(Json(ConversationResponse {
        id: row.id.to_string(),
        title: row.title,
        created_at: row.created_at.timestamp_millis(),
        updated_at: row.updated_at.timestamp_millis(),
    }))
}

pub async fn delete_conversation(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    repo.delete_conversation(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(StatusCode::NO_CONTENT)
}
