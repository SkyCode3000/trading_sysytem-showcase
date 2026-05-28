use super::super::errors::send_ai_error;
use super::persistence::{save_assistant_message, save_initial_chat_messages};
use super::*;
use crate::services::ai as ai_service;
use crate::services::ai::audit::{record_ai_gateway_run, AiGatewayRunLog};
use crate::services::ai::budget::AiTokenBudget;
use crate::services::ai::envelope::AiResponseEnvelope;
use crate::services::ai::gateway::{local_intent_fallback, validate_intent_result};
use crate::services::ai::intent::{
    AiContextScope, AiGatewayRequest, AiIntentMode, AiSourceRef, AiSurface,
};
use crate::services::ops::{self as ops_service, OpsExecuteRequest, OpsExecuteResponse};

pub(super) async fn try_handle_local_ops_route(
    state: &AppState,
    user_id: uuid::Uuid,
    request_id: &str,
    request: &crate::handlers::ai_contract::AiChatRequest,
    request_messages: &[serde_json::Value],
    is_continuation: bool,
    conversation_id: uuid::Uuid,
    context_hash: &str,
    token_budget: &AiTokenBudget,
    out_tx: &mpsc::Sender<OutboundMessage>,
) -> bool {
    let Some(text) = latest_user_text(request)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return false;
    };
    let gateway_request = AiGatewayRequest {
        surface: AiSurface::Ui,
        mode: AiIntentMode::Route,
        text: text.to_string(),
        context_scope: AiContextScope::UserPrivate,
        conversation_id: Some(conversation_id),
        request_id: Some(request_id.to_string()),
        source_refs: vec![AiSourceRef {
            kind: "web_chat".to_string(),
            id: request_id.to_string(),
            label: None,
        }],
        safe_context: Some(serde_json::json!({
            "conversation_id": request.conversation_id.as_str(),
            "theme_id": request.theme_id.as_deref(),
            "model": request.model.as_str(),
        })),
    };
    let Some(intent) = local_intent_fallback(&gateway_request) else {
        return false;
    };
    if !matches!(intent.mode, AiIntentMode::Route) {
        return false;
    }
    let Some(capability_id) = intent
        .proposed_capability_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return false;
    };
    if capability_id != "portfolio.risk_summary" {
        return false;
    }
    if let Err(error) = validate_intent_result(AiSurface::Ui, &intent) {
        send_ai_error(out_tx, request_id, error.to_string()).await;
        return true;
    }

    if let Err(error) = ai_service::ensure_conversation(state, user_id, conversation_id).await {
        send_ai_error(out_tx, request_id, error.message).await;
        return true;
    }

    let ai_repo = AiRepository::new(state.db().pool().clone());
    save_initial_chat_messages(
        &ai_repo,
        conversation_id,
        user_id,
        request_messages,
        is_continuation,
    )
    .await;

    let params = intent
        .proposed_payload
        .clone()
        .unwrap_or_else(|| serde_json::json!({}));
    let started_at = Instant::now();
    let ops = match ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: capability_id.to_string(),
            surface: Some("ui".to_string()),
            request_id: Some(format!(
                "web-ai-{request_id}-{}",
                safe_request_key_part(capability_id)
            )),
            confirmation_token: None,
            confirmation_chat_id: None,
            params,
        },
    )
    .await
    {
        Ok(ops) => ops,
        Err(error) => {
            let message = error.message.clone();
            let _ = record_local_ops_route(
                state,
                user_id,
                request_id,
                conversation_id,
                context_hash,
                &intent,
                "failed",
                Some(&message),
                token_budget,
                Some(started_at.elapsed().as_millis() as i64),
            )
            .await;
            send_ai_error(out_tx, request_id, message).await;
            return true;
        }
    };
    let summary = ops_summary_text(&ops);
    let usage_ledger = record_local_ops_route(
        state,
        user_id,
        request_id,
        conversation_id,
        context_hash,
        &intent,
        "succeeded",
        Some(&summary),
        token_budget,
        Some(started_at.elapsed().as_millis() as i64),
    )
    .await;
    save_assistant_message(&ai_repo, conversation_id, user_id, &summary, &[]).await;
    let _ = ai_repo.touch_conversation(conversation_id).await;

    let envelope = envelope_for_ops_response(&ops, &summary, usage_ledger.as_ref());
    let _ = out_tx
        .send(OutboundMessage::new(
            serde_json::json!({
                "type": "ai_done",
                "request_id": request_id,
                "envelope": envelope,
            }),
            "ai_chat",
            "request",
            None,
        ))
        .await;
    true
}

async fn record_local_ops_route(
    state: &AppState,
    user_id: uuid::Uuid,
    request_id: &str,
    conversation_id: uuid::Uuid,
    context_hash: &str,
    intent: &crate::services::ai::intent::AiIntentResult,
    status: &str,
    response_text: Option<&str>,
    token_budget: &AiTokenBudget,
    latency_ms: Option<i64>,
) -> Option<serde_json::Value> {
    let safety_flags = serde_json::json!(&intent.safety_flags);
    match record_ai_gateway_run(
        state,
        AiGatewayRunLog {
            user_id,
            surface: "web",
            task: "route",
            provider: "local_rule_engine",
            model: None,
            request_id: Some(request_id),
            conversation_id: Some(conversation_id),
            context_hash: Some(context_hash),
            source: "web_local_fallback",
            status,
            intent_mode: Some(intent.mode.as_str()),
            proposed_capability_id: intent.proposed_capability_id.as_deref(),
            requires_confirmation: intent.requires_confirmation,
            safety_flags: &safety_flags,
            provider_usage: None,
            response_text,
            tool_call_count: 0,
            token_budget: Some(token_budget),
            latency_ms,
            error_code: None,
            error: (status != "succeeded").then_some(response_text.unwrap_or("local route failed")),
            redacted_preview: response_text.or(Some(intent.redacted_preview.as_str())),
        },
    )
    .await
    {
        Ok(usage_ledger) => Some(usage_ledger),
        Err(error) => {
            tracing::warn!(error = %error.message, "failed to record local websocket AI route");
            None
        }
    }
}

fn envelope_for_ops_response(
    response: &OpsExecuteResponse,
    summary: &str,
    usage_ledger: Option<&serde_json::Value>,
) -> AiResponseEnvelope {
    let cards = response
        .result
        .pointer("/web/cards")
        .or_else(|| response.result.get("cards"))
        .and_then(serde_json::Value::as_array)
        .cloned()
        .unwrap_or_default();
    let risk_flags = response
        .result
        .get("risk_checks")
        .and_then(serde_json::Value::as_array)
        .map(|checks| {
            checks
                .iter()
                .filter(|check| {
                    !matches!(
                        check.get("status").and_then(serde_json::Value::as_str),
                        Some("ok") | Some("info")
                    )
                })
                .filter_map(|check| {
                    check
                        .get("id")
                        .and_then(serde_json::Value::as_str)
                        .map(ToOwned::to_owned)
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    AiResponseEnvelope::text(summary, usage_ledger)
        .with_cards(cards)
        .with_risk_flags(risk_flags)
}

fn latest_user_text(request: &crate::handlers::ai_contract::AiChatRequest) -> Option<&str> {
    request
        .messages
        .iter()
        .rev()
        .find(|message| message.role == "user")
        .and_then(|message| message.content.as_deref())
}

fn ops_summary_text(response: &OpsExecuteResponse) -> String {
    response
        .result
        .get("telegram_summary")
        .and_then(serde_json::Value::as_str)
        .or_else(|| {
            response
                .result
                .pointer("/summary/text")
                .and_then(serde_json::Value::as_str)
        })
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("Portfolio risk summary is ready.")
        .to_string()
}

fn safe_request_key_part(value: &str) -> String {
    value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect()
}
