use super::*;

#[derive(Debug, Serialize)]
pub struct MessageResponse {
    pub id: String,
    pub role: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Serialize)]
pub struct MessagesListResponse {
    pub messages: Vec<MessageResponse>,
}

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<MessagesListResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    let rows = repo
        .list_messages(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    Ok(Json(MessagesListResponse {
        messages: rows
            .into_iter()
            .map(|r| MessageResponse {
                id: r.id.to_string(),
                role: r.role,
                content: r.content,
                tool_calls: r.tool_calls,
                tool_call_id: r.tool_call_id,
                name: r.name,
                created_at: r.created_at.timestamp_millis(),
            })
            .collect(),
    }))
}

#[derive(Debug, Deserialize)]
pub struct AddMessageRequest {
    pub role: String,
    pub content: String,
    pub tool_calls: Option<serde_json::Value>,
    pub tool_call_id: Option<String>,
    pub name: Option<String>,
}

pub async fn add_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<AddMessageRequest>,
) -> Result<Json<MessageResponse>, (StatusCode, Json<ErrorResponse>)> {
    let conv_id = parse_uuid(&id)?;
    let repo = AiRepository::new(state.db().pool().clone());
    repo.get_conversation(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Conversation not found"))?;
    let row = repo
        .add_message(
            conv_id,
            auth.id,
            &req.role,
            &req.content,
            req.tool_calls.as_ref(),
            req.tool_call_id.as_deref(),
            req.name.as_deref(),
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    Ok(Json(MessageResponse {
        id: row.id.to_string(),
        role: row.role,
        content: row.content,
        tool_calls: row.tool_calls,
        tool_call_id: row.tool_call_id,
        name: row.name,
        created_at: row.created_at.timestamp_millis(),
    }))
}
