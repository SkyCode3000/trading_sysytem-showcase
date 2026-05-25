use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
use crate::services::ai::gateway::{
    build_intent_messages, local_intent_fallback, parse_intent_result, validate_intent_result,
};
use crate::services::ai::intent::{
    AiContextScope, AiGatewayRequest, AiIntentMode, AiIntentResult, AiSourceRef, AiSurface,
};
use crate::services::ai::{self as ai_service, OpenRouterChatCompletionRequest};
use crate::state::AppState;

const DEFAULT_AI_MAX_TOKENS: u32 = 700;

#[derive(Debug, Deserialize)]
pub struct TelegramControlAiPreviewRequest {
    pub text: String,
    #[serde(default)]
    pub mode: Option<String>,
    #[serde(default)]
    pub context_scope: Option<String>,
    #[serde(default)]
    pub conversation_id: Option<Uuid>,
    #[serde(default)]
    pub request_id: Option<String>,
    #[serde(default)]
    pub source_refs: Vec<AiSourceRef>,
    #[serde(default)]
    pub safe_context: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct TelegramControlAiPreviewResponse {
    pub source: &'static str,
    pub intent: AiIntentResult,
}

pub async fn preview_ai(
    state: &AppState,
    user_id: Uuid,
    req: TelegramControlAiPreviewRequest,
) -> Result<TelegramControlAiPreviewResponse, ApiError> {
    let gateway_request = request_to_gateway(req)?;

    if let Some(intent) = local_intent_fallback(&gateway_request) {
        validate_intent_result(AiSurface::Telegram, &intent)
            .map_err(|error| ApiError::invalid_request(error.to_string()))?;
        return Ok(TelegramControlAiPreviewResponse {
            source: "local_fallback",
            intent,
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
    })
}

fn request_to_gateway(req: TelegramControlAiPreviewRequest) -> Result<AiGatewayRequest, ApiError> {
    let text = req.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::invalid_request("text is required"));
    }

    Ok(AiGatewayRequest {
        surface: AiSurface::Telegram,
        mode: parse_mode(req.mode.as_deref())?,
        text,
        context_scope: parse_context_scope(req.context_scope.as_deref())?,
        conversation_id: req.conversation_id,
        request_id: req.request_id,
        source_refs: req.source_refs,
        safe_context: req.safe_context,
    })
}

fn gateway_request_context(request: &AiGatewayRequest) -> Value {
    json!({
        "surface": request.surface.as_str(),
        "context_scope": request.context_scope.as_str(),
        "source_refs": request.source_refs,
        "provided": request.safe_context,
    })
}

fn parse_mode(value: Option<&str>) -> Result<AiIntentMode, ApiError> {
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

fn parse_context_scope(value: Option<&str>) -> Result<AiContextScope, ApiError> {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_text_request_to_telegram_gateway_request() {
        let request = request_to_gateway(TelegramControlAiPreviewRequest {
            text: " покажи ботов ".to_string(),
            mode: Some("route".to_string()),
            context_scope: None,
            conversation_id: None,
            request_id: Some("request-1".to_string()),
            source_refs: Vec::new(),
            safe_context: None,
        })
        .unwrap();

        assert_eq!(request.surface, AiSurface::Telegram);
        assert_eq!(request.mode, AiIntentMode::Route);
        assert_eq!(request.context_scope, AiContextScope::PublicSafe);
        assert_eq!(request.text, "покажи ботов");
    }

    #[test]
    fn rejects_blank_text() {
        let error = request_to_gateway(TelegramControlAiPreviewRequest {
            text: "  ".to_string(),
            mode: None,
            context_scope: None,
            conversation_id: None,
            request_id: None,
            source_refs: Vec::new(),
            safe_context: None,
        })
        .unwrap_err();

        assert!(error.message.contains("text is required"));
    }

    #[test]
    fn rejects_unknown_mode() {
        let error = parse_mode(Some("execute")).unwrap_err();

        assert!(error.message.contains("unsupported AI mode"));
    }
}
