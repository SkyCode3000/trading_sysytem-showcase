use super::*;
use crate::services::ai as ai_service;
use crate::services::ai::audit::{record_ai_gateway_run, stable_json_hash, AiGatewayRunLog};
use crate::services::ai::budget::{select_ai_token_budget, AiBudgetSurface, AiTokenBudget};
use crate::services::ai::envelope::AiResponseEnvelope;
use serde_json::json;
use std::time::Instant;

#[derive(Debug, Serialize)]
pub struct AiChatResponse {
    pub message: MessageResponse,
    pub usage: Option<serde_json::Value>,
    pub envelope: AiResponseEnvelope,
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

    let request_messages = req.messages_json();
    let latest_user_text = latest_user_text(&req).unwrap_or_default();
    let token_budget = select_ai_token_budget(AiBudgetSurface::Web, latest_user_text);
    let context_hash = stable_json_hash(&json!({
        "conversation_id": req.conversation_id.clone(),
        "messages": request_messages.clone(),
        "tools": req.tools.clone(),
    }));

    let route = match ai_service::resolve_openrouter_route(&state, auth.id, Some(&req.model)).await
    {
        Ok(route) => route,
        Err(error) => {
            record_http_ai_error(
                &state,
                auth.id,
                &req,
                None,
                Some(&context_hash),
                error.code.as_str(),
                &error.message,
                Some(&token_budget),
                None,
            )
            .await;
            return Err(error_response(error));
        }
    };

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

    let started_at = Instant::now();
    let completion = match ai_service::complete_chat(
        &route.token,
        ai_service::OpenRouterChatCompletionRequest {
            model: route.model.clone(),
            messages: request_messages,
            tools: req.tools.clone(),
            max_tokens: Some(token_budget.max_output_tokens),
        },
    )
    .await
    {
        Ok(completion) => completion,
        Err(error) => {
            record_http_ai_error(
                &state,
                auth.id,
                &req,
                Some(&route.model),
                Some(&context_hash),
                error.code.as_str(),
                &error.message,
                Some(&token_budget),
                Some(started_at.elapsed().as_millis() as i64),
            )
            .await;
            return Err(error_response(error));
        }
    };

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

    let tool_call_count = completion
        .tool_calls
        .as_ref()
        .and_then(|value| value.as_array())
        .map(Vec::len)
        .unwrap_or_default();
    let safety_flags = json!([]);
    let usage_ledger = record_ai_gateway_run(
        &state,
        AiGatewayRunLog {
            user_id: auth.id,
            surface: "web",
            task: "answer",
            provider: "openrouter",
            model: Some(&route.model),
            request_id: None,
            conversation_id: Some(conv_id),
            context_hash: Some(&context_hash),
            source: "web_chat",
            status: "succeeded",
            intent_mode: None,
            proposed_capability_id: None,
            requires_confirmation: false,
            safety_flags: &safety_flags,
            provider_usage: completion.usage.as_ref(),
            response_text: Some(&completion.content),
            tool_call_count,
            token_budget: Some(&token_budget),
            latency_ms: Some(started_at.elapsed().as_millis() as i64),
            error_code: None,
            error: None,
            redacted_preview: Some(&completion.content),
        },
    )
    .await
    .map_err(error_response)?;
    let envelope = AiResponseEnvelope::text(&completion.content, Some(&usage_ledger));

    Ok(Json(AiChatResponse {
        message: saved,
        usage: Some(usage_ledger),
        envelope,
    }))
}

fn latest_user_text(req: &AiChatRequest) -> Option<&str> {
    req.messages
        .iter()
        .rev()
        .find(|message| message.role == "user")
        .and_then(|message| message.content.as_deref())
}

async fn record_http_ai_error(
    state: &AppState,
    user_id: Uuid,
    req: &AiChatRequest,
    model: Option<&str>,
    context_hash: Option<&str>,
    error_code: &str,
    error: &str,
    token_budget: Option<&AiTokenBudget>,
    latency_ms: Option<i64>,
) {
    let safety_flags = json!([]);
    let _ = record_ai_gateway_run(
        state,
        AiGatewayRunLog {
            user_id,
            surface: "web",
            task: "answer",
            provider: "openrouter",
            model: model.or(Some(req.model.as_str())),
            request_id: None,
            conversation_id: uuid::Uuid::parse_str(&req.conversation_id).ok(),
            context_hash,
            source: "web_chat",
            status: "failed",
            intent_mode: None,
            proposed_capability_id: None,
            requires_confirmation: false,
            safety_flags: &safety_flags,
            provider_usage: None,
            response_text: Some(error),
            tool_call_count: 0,
            token_budget,
            latency_ms,
            error_code: Some(error_code),
            error: Some(error),
            redacted_preview: Some(error),
        },
    )
    .await;
}
