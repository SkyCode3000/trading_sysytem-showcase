use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

use axum::http::StatusCode;
use serde_json::{json, Value};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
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

const DEFAULT_AI_MAX_TOKENS: u32 = 700;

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
        return Ok(ai_policy_refusal(
            &gateway_request,
            "Telegram Control is disabled for this workspace.",
        ));
    }
    if !control_settings.ai_enabled {
        return Ok(ai_policy_refusal(
            &gateway_request,
            "Telegram AI is disabled for this workspace. Use deterministic commands from /help.",
        ));
    }
    if !ai_mode_allowed(&control_settings, gateway_request.mode.as_str()) {
        return Ok(ai_policy_refusal(
            &gateway_request,
            "This Telegram AI task is disabled by workspace policy.",
        ));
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
        return Ok(TelegramControlAiPreviewResponse {
            source: "local_fallback",
            intent,
            audit,
        });
    }

    let settings = ai_service::get_settings(state, user_id).await?;
    let token = settings.openrouter_token.ok_or_else(|| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            ErrorCode::ApiInvalidRequest,
            "AI is not configured. Set OpenRouter token in AI settings, or use deterministic Telegram commands.",
            ErrorMetadata::default(),
        )
    })?;
    let model = settings
        .selected_model
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                ErrorCode::ApiInvalidRequest,
                "AI model is not selected. Choose a model in AI settings before using Telegram AI.",
                ErrorMetadata::default(),
            )
        })?;

    let context = gateway_request_context(&gateway_request);
    let messages = build_intent_messages(&gateway_request, context);
    let completion = ai_service::complete_chat(
        &token,
        OpenRouterChatCompletionRequest {
            model,
            messages,
            tools: None,
            max_tokens: Some(DEFAULT_AI_MAX_TOKENS),
        },
    )
    .await?;
    let intent = parse_intent_result(&completion.content)
        .map_err(|error| ApiError::invalid_request(format!("Invalid AI intent JSON: {error}")))?;
    validate_intent_result(AiSurface::Telegram, &intent)
        .map_err(|error| ApiError::invalid_request(error.to_string()))?;

    Ok(TelegramControlAiPreviewResponse {
        source: "ai_gateway",
        intent,
        audit: ai_audit_metadata(&gateway_request),
    })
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
