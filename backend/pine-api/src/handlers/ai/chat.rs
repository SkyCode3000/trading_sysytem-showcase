use super::*;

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

    // Get OpenRouter token from user settings
    let user_repo = UserRepository::new(state.db().pool().clone());
    let profile = user_repo
        .get_profile(auth.id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    let ai_settings = profile
        .as_ref()
        .map(|p| extract_ai_settings(&p.settings))
        .unwrap_or_default();

    let token = ai_settings.openrouter_token.ok_or_else(|| {
        error_response_with_code(
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::ApiInvalidRequest,
            "OpenRouter token not configured. Set it in AI settings.".to_string(),
            ErrorMetadata::default(),
        )
    })?;

    let ai_repo = AiRepository::new(state.db().pool().clone());

    // Verify conversation belongs to user
    ai_repo
        .get_conversation(auth.id, conv_id)
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?
        .ok_or_else(|| not_found("Conversation not found"))?;

    // Save the last user message
    if let Some(last_user) = req.messages.iter().rev().find(|m| m.role == "user") {
        let content = last_user.content.clone().unwrap_or_default();
        ai_repo
            .add_message(conv_id, auth.id, "user", &content, None, None, None)
            .await
            .map_err(|e| error_response(ApiError::internal(e.to_string())))?;
    }

    // Build OpenRouter request body
    let mut or_body = serde_json::json!({
        "model": req.model,
        "messages": req.messages,
    });
    if let Some(tools) = &req.tools {
        or_body["tools"] = tools.clone();
        or_body["tool_choice"] = serde_json::json!("auto");
    }

    // Call OpenRouter
    let http = Client::new();
    let or_resp = http
        .post("https://openrouter.ai/api/v1/chat/completions")
        .bearer_auth(&token)
        .header("HTTP-Referer", "https://pine-terminal.app")
        .header("X-Title", "Pine Terminal")
        .json(&or_body)
        .send()
        .await
        .map_err(|e| {
            error_response(ApiError::internal(format!(
                "OpenRouter request failed: {e}"
            )))
        })?;

    if !or_resp.status().is_success() {
        let status = or_resp.status();
        let body = or_resp.text().await.unwrap_or_default();
        return Err(error_response_with_code(
            StatusCode::BAD_GATEWAY,
            ErrorCode::ApiInvalidRequest,
            format!("OpenRouter error {status}: {body}"),
            ErrorMetadata::default(),
        ));
    }

    let or_json: serde_json::Value = or_resp.json().await.map_err(|e| {
        error_response(ApiError::internal(format!(
            "Failed to parse OpenRouter response: {e}"
        )))
    })?;

    let choice = or_json
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .ok_or_else(|| {
            error_response(ApiError::internal(
                "Invalid OpenRouter response format".to_string(),
            ))
        })?;

    let role = choice
        .get("role")
        .and_then(|r| r.as_str())
        .unwrap_or("assistant")
        .to_string();
    let content = choice
        .get("content")
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_string();
    let tool_calls = choice.get("tool_calls").cloned();

    // Save assistant message
    let saved = ai_repo
        .add_message(
            conv_id,
            auth.id,
            &role,
            &content,
            tool_calls.as_ref(),
            None,
            None,
        )
        .await
        .map_err(|e| error_response(ApiError::internal(e.to_string())))?;

    // Touch conversation updated_at
    let _ = ai_repo.touch_conversation(conv_id).await;

    let usage = or_json.get("usage").cloned();

    Ok(Json(AiChatResponse {
        message: MessageResponse {
            id: saved.id.to_string(),
            role: saved.role,
            content: saved.content,
            tool_calls: saved.tool_calls,
            tool_call_id: saved.tool_call_id,
            name: saved.name,
            created_at: saved.created_at.timestamp_millis(),
        },
        usage,
    }))
}
