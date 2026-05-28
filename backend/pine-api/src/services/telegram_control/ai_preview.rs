use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::time::Instant;

use axum::http::StatusCode;
use serde_json::{json, Value};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
use crate::services::ai::audit::{record_ai_gateway_run, AiGatewayRunLog};
use crate::services::ai::budget::{select_ai_token_budget, AiBudgetSurface, AiTokenBudget};
use crate::services::ai::envelope::AiResponseEnvelope;
use crate::services::ai::gateway::{
    build_intent_messages, local_intent_fallback, parse_intent_result, validate_intent_result,
};
use crate::services::ai::intent::{
    AiContextScope, AiGatewayRequest, AiIntentMode, AiIntentResult, AiSurface,
};
use crate::services::ai::{self as ai_service, OpenRouterChatCompletionRequest};
use crate::state::AppState;

use super::settings::{ai_mode_allowed, parse_telegram_control_settings};
use super::types::{
    TelegramControlAiAuditMetadata, TelegramControlAiPreviewRequest,
    TelegramControlAiPreviewResponse,
};

pub async fn preview_ai(
    state: &AppState,
    user_id: Uuid,
    req: TelegramControlAiPreviewRequest,
) -> Result<TelegramControlAiPreviewResponse, ApiError> {
    let gateway_request = request_to_gateway(req)?;
    let control_settings = state
        .user_repo()
        .get_profile(user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .as_ref()
        .map(|profile| parse_telegram_control_settings(&profile.settings))
        .unwrap_or_default();
    if !control_settings.enabled {
        let response = ai_policy_refusal(
            &gateway_request,
            "Telegram Control is disabled for this workspace.",
        );
        record_ai_gateway_intent(
            state,
            user_id,
            &gateway_request,
            "policy",
            None,
            response.source,
            "refused",
            &response.intent,
            None,
            None,
            None,
        )
        .await?;
        return Ok(response);
    }
    if !control_settings.ai_enabled {
        let response = ai_policy_refusal(
            &gateway_request,
            "Telegram AI is disabled for this workspace. Use deterministic commands from /help.",
        );
        record_ai_gateway_intent(
            state,
            user_id,
            &gateway_request,
            "policy",
            None,
            response.source,
            "refused",
            &response.intent,
            None,
            None,
            None,
        )
        .await?;
        return Ok(response);
    }
    if !ai_mode_allowed(&control_settings, gateway_request.mode.as_str()) {
        let response = ai_policy_refusal(
            &gateway_request,
            "This Telegram AI task is disabled by workspace policy.",
        );
        record_ai_gateway_intent(
            state,
            user_id,
            &gateway_request,
            "policy",
            None,
            response.source,
            "refused",
            &response.intent,
            None,
            None,
            None,
        )
        .await?;
        return Ok(response);
    }
    preview_ai_gateway_request(state, user_id, gateway_request).await
}

pub(super) async fn preview_ai_gateway_request(
    state: &AppState,
    user_id: Uuid,
    gateway_request: AiGatewayRequest,
) -> Result<TelegramControlAiPreviewResponse, ApiError> {
    if let Some(intent) = local_intent_fallback(&gateway_request) {
        validate_intent_result(AiSurface::Telegram, &intent)
            .map_err(|error| ApiError::invalid_request(error.to_string()))?;
        let audit = ai_audit_metadata(&gateway_request);
        let token_budget = select_ai_token_budget(AiBudgetSurface::Telegram, &gateway_request.text);
        let usage_ledger = record_ai_gateway_intent(
            state,
            user_id,
            &gateway_request,
            "local_rule_engine",
            None,
            "local_fallback",
            "succeeded",
            &intent,
            None,
            None,
            Some(&token_budget),
        )
        .await?;
        let response = TelegramControlAiPreviewResponse {
            source: "local_fallback",
            envelope: envelope_for_intent(&intent, Some(&usage_ledger)),
            intent,
            audit,
        };
        return Ok(response);
    }

    let settings = ai_service::get_settings(state, user_id).await?;
    let token = match settings.openrouter_token {
        Some(token) => token,
        None => {
            let message = "AI is not configured. Set OpenRouter token in AI settings, or use deterministic Telegram commands.";
            record_ai_gateway_error(
                state,
                user_id,
                &gateway_request,
                "openrouter",
                None,
                "ai_gateway",
                None,
                ErrorCode::ApiInvalidRequest.as_str(),
                message,
            )
            .await?;
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::ApiInvalidRequest,
                message,
                ErrorMetadata::default(),
            ));
        }
    };
    let model = match settings
        .selected_model
        .filter(|value| !value.trim().is_empty())
    {
        Some(model) => model,
        None => {
            let message =
                "AI model is not selected. Choose a model in AI settings before using Telegram AI.";
            record_ai_gateway_error(
                state,
                user_id,
                &gateway_request,
                "openrouter",
                None,
                "ai_gateway",
                None,
                ErrorCode::ApiInvalidRequest.as_str(),
                message,
            )
            .await?;
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::ApiInvalidRequest,
                message,
                ErrorMetadata::default(),
            ));
        }
    };

    let context = gateway_request_context(&gateway_request);
    let messages = build_intent_messages(&gateway_request, context);
    let token_budget = select_ai_token_budget(AiBudgetSurface::Telegram, &gateway_request.text);
    let started_at = Instant::now();
    let completion = match ai_service::complete_chat(
        &token,
        OpenRouterChatCompletionRequest {
            model: model.clone(),
            messages,
            tools: None,
            max_tokens: Some(token_budget.max_output_tokens),
        },
    )
    .await
    {
        Ok(completion) => completion,
        Err(error) => {
            let message = error.message.clone();
            record_ai_gateway_error(
                state,
                user_id,
                &gateway_request,
                "openrouter",
                Some(&model),
                "ai_gateway",
                Some(started_at.elapsed().as_millis() as i64),
                error.code.as_str(),
                &message,
            )
            .await?;
            return Err(error);
        }
    };
    let intent = match parse_intent_result(&completion.content) {
        Ok(intent) => intent,
        Err(error) => {
            let message = format!("Invalid AI intent JSON: {error}");
            record_ai_gateway_error(
                state,
                user_id,
                &gateway_request,
                "openrouter",
                Some(&model),
                "ai_gateway",
                Some(started_at.elapsed().as_millis() as i64),
                ErrorCode::ApiInvalidRequest.as_str(),
                &message,
            )
            .await?;
            return Err(ApiError::invalid_request(message));
        }
    };
    if let Err(error) = validate_intent_result(AiSurface::Telegram, &intent) {
        let message = error.to_string();
        record_ai_gateway_error(
            state,
            user_id,
            &gateway_request,
            "openrouter",
            Some(&model),
            "ai_gateway",
            Some(started_at.elapsed().as_millis() as i64),
            ErrorCode::ApiInvalidRequest.as_str(),
            &message,
        )
        .await?;
        return Err(ApiError::invalid_request(message));
    }

    let usage_ledger = record_ai_gateway_intent(
        state,
        user_id,
        &gateway_request,
        "openrouter",
        Some(&model),
        "ai_gateway",
        "succeeded",
        &intent,
        completion.usage.as_ref(),
        Some(started_at.elapsed().as_millis() as i64),
        Some(&token_budget),
    )
    .await?;

    let response = TelegramControlAiPreviewResponse {
        source: "ai_gateway",
        envelope: envelope_for_intent(&intent, Some(&usage_ledger)),
        intent,
        audit: ai_audit_metadata(&gateway_request),
    };

    Ok(response)
}

fn ai_audit_metadata(request: &AiGatewayRequest) -> TelegramControlAiAuditMetadata {
    TelegramControlAiAuditMetadata {
        surface: request.surface.as_str(),
        task: request.mode.as_str(),
        request_id: request.request_id.clone(),
        conversation_id: request.conversation_id,
        context_hash: request.safe_context.as_ref().map(stable_value_hash),
    }
}

fn ai_policy_refusal(
    request: &AiGatewayRequest,
    message: impl Into<String>,
) -> TelegramControlAiPreviewResponse {
    let message = message.into();
    TelegramControlAiPreviewResponse {
        source: "telegram_control_policy",
        envelope: AiResponseEnvelope::text(&message, None)
            .with_risk_flags(vec!["telegram_control_policy".to_string()]),
        intent: AiIntentResult {
            mode: AiIntentMode::Refuse,
            confidence: 1.0,
            answer: Some(message.clone()),
            proposed_capability_id: None,
            proposed_payload: None,
            requires_confirmation: false,
            safety_flags: vec!["telegram_control_policy".to_string()],
            source_refs: request.source_refs.clone(),
            redacted_preview: message,
        },
        audit: ai_audit_metadata(request),
    }
}

fn stable_value_hash(value: &Value) -> String {
    let mut hasher = DefaultHasher::new();
    value.to_string().hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

async fn record_ai_gateway_intent(
    state: &AppState,
    user_id: Uuid,
    request: &AiGatewayRequest,
    provider: &str,
    model: Option<&str>,
    source: &str,
    status: &str,
    intent: &AiIntentResult,
    usage: Option<&Value>,
    latency_ms: Option<i64>,
    token_budget: Option<&AiTokenBudget>,
) -> Result<Value, ApiError> {
    let context_hash = request.safe_context.as_ref().map(stable_value_hash);
    let safety_flags = json!(intent.safety_flags);
    let response_text = intent
        .answer
        .as_deref()
        .unwrap_or(intent.redacted_preview.as_str());
    record_ai_gateway_run(
        state,
        AiGatewayRunLog {
            user_id,
            surface: request.surface.as_str(),
            task: request.mode.as_str(),
            provider,
            model,
            request_id: request.request_id.as_deref(),
            conversation_id: request.conversation_id,
            context_hash: context_hash.as_deref(),
            source,
            status,
            intent_mode: Some(intent.mode.as_str()),
            proposed_capability_id: intent.proposed_capability_id.as_deref(),
            requires_confirmation: intent.requires_confirmation,
            safety_flags: &safety_flags,
            provider_usage: usage,
            response_text: Some(response_text),
            tool_call_count: 0,
            token_budget,
            latency_ms,
            error_code: None,
            error: None,
            redacted_preview: Some(intent.redacted_preview.as_str()),
        },
    )
    .await
}

async fn record_ai_gateway_error(
    state: &AppState,
    user_id: Uuid,
    request: &AiGatewayRequest,
    provider: &str,
    model: Option<&str>,
    source: &str,
    latency_ms: Option<i64>,
    error_code: &str,
    error: &str,
) -> Result<(), ApiError> {
    let context_hash = request.safe_context.as_ref().map(stable_value_hash);
    let safety_flags = json!([]);
    let preview = truncate_preview(error, 500);
    record_ai_gateway_run(
        state,
        AiGatewayRunLog {
            user_id,
            surface: request.surface.as_str(),
            task: request.mode.as_str(),
            provider,
            model,
            request_id: request.request_id.as_deref(),
            conversation_id: request.conversation_id,
            context_hash: context_hash.as_deref(),
            source,
            status: "failed",
            intent_mode: None,
            proposed_capability_id: None,
            requires_confirmation: false,
            safety_flags: &safety_flags,
            provider_usage: None,
            response_text: Some(error),
            tool_call_count: 0,
            token_budget: None,
            latency_ms,
            error_code: Some(error_code),
            error: Some(error),
            redacted_preview: Some(preview.as_str()),
        },
    )
    .await?;
    Ok(())
}

fn envelope_for_intent(
    intent: &AiIntentResult,
    usage_ledger: Option<&Value>,
) -> AiResponseEnvelope {
    let summary = intent
        .answer
        .as_deref()
        .unwrap_or(intent.redacted_preview.as_str());
    AiResponseEnvelope::text(summary, usage_ledger).with_risk_flags(intent.safety_flags.clone())
}

fn truncate_preview(value: &str, max_chars: usize) -> String {
    value.chars().take(max_chars).collect()
}

pub(super) fn request_to_gateway(
    req: TelegramControlAiPreviewRequest,
) -> Result<AiGatewayRequest, ApiError> {
    crate::services::control_input::ControlInputRequest {
        text: req.text,
        surface: AiSurface::Telegram,
        mode: parse_mode(req.mode.as_deref())?,
        context_scope: parse_context_scope(req.context_scope.as_deref())?,
        conversation_id: req.conversation_id,
        request_id: req.request_id,
        source_refs: req.source_refs,
        safe_context: req.safe_context,
    }
    .gateway_request()
}

fn gateway_request_context(request: &AiGatewayRequest) -> Value {
    json!({
        "surface": request.surface.as_str(),
        "context_scope": request.context_scope.as_str(),
        "source_refs": request.source_refs,
        "provided": request.safe_context,
    })
}

pub(super) fn parse_mode(value: Option<&str>) -> Result<AiIntentMode, ApiError> {
    match value
        .unwrap_or("route")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "answer" => Ok(AiIntentMode::Answer),
        "summarize" => Ok(AiIntentMode::Summarize),
        "explain" => Ok(AiIntentMode::Explain),
        "route" => Ok(AiIntentMode::Route),
        "draft" => Ok(AiIntentMode::Draft),
        "clarify" => Ok(AiIntentMode::Clarify),
        "refuse" => Ok(AiIntentMode::Refuse),
        other => Err(ApiError::invalid_request(format!(
            "unsupported AI mode: {other}"
        ))),
    }
}

pub(super) fn parse_context_scope(value: Option<&str>) -> Result<AiContextScope, ApiError> {
    match value
        .unwrap_or("public_safe")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "public_safe" | "public" => Ok(AiContextScope::PublicSafe),
        "user_private" | "user" => Ok(AiContextScope::UserPrivate),
        "owner_private" | "owner" => Ok(AiContextScope::OwnerPrivate),
        other => Err(ApiError::invalid_request(format!(
            "unsupported AI context scope: {other}"
        ))),
    }
}
