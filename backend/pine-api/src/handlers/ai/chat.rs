use super::*;
use crate::services::ai as ai_service;

#[derive(Debug, Serialize)]
pub struct AiChatResponse {
    pub message: MessageResponse,
    pub usage: Option<serde_json::Value>,
}

pub async fn ai_chat(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<AiChatRequest>,
) -> Result<Json<AiChatResponse>, (StatusCode, Json<ErrorResponse>)> {
    req.validate_basic().map_err(|message| {
        error_response_with_code(
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::ApiInvalidRequest,
            message.to_string(),
            ErrorMetadata::default(),
        )
    })?;
    let conv_id = parse_uuid(&req.conversation_id)?;

    let token = ai_service::require_openrouter_token(&state, auth.id)
        .await
        .map_err(error_response)?;

    ai_service::ensure_conversation(&state, auth.id, conv_id)
        .await
        .map_err(error_response)?;

    // Save the last user message
    if let Some(last_user) = req.messages.iter().rev().find(|m| m.role == "user") {
        let content = last_user.content.clone().unwrap_or_default();
        ai_service::add_user_message(&state, auth.id, conv_id, &content)
            .await
            .map_err(error_response)?;
    }

    let completion = ai_service::complete_chat(
        &token,
        ai_service::OpenRouterChatCompletionRequest {
            model: req.model.clone(),
            messages: req.messages_json(),
            tools: req.tools.clone(),
            max_tokens: req.max_tokens,
        },
    )
    .await
    .map_err(error_response)?;

    // Save assistant message
    let saved = ai_service::add_assistant_message(
        &state,
        auth.id,
        conv_id,
        &completion.role,
        &completion.content,
        completion.tool_calls.as_ref(),
    )
    .await
    .map_err(error_response)?;

    // Touch conversation updated_at
    let _ = ai_service::touch_conversation(&state, conv_id).await;

    Ok(Json(AiChatResponse {
        message: saved,
        usage: completion.usage,
    }))
}
