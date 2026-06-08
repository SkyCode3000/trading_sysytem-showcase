use super::super::errors::send_ai_error;
use super::frontend_tools::is_frontend_tool;
use super::local_ops::try_handle_local_ops_route;
use super::openrouter::stream_openrouter_round;
use super::persistence::{save_assistant_message, save_initial_chat_messages, save_tool_message};
use super::*;
use crate::services::ai as ai_service;
use crate::services::ai::audit::{record_ai_gateway_run, stable_json_hash, AiGatewayRunLog};
use crate::services::ai::budget::{select_ai_token_budget, AiBudgetSurface, AiTokenBudget};
use crate::services::ai::envelope::AiResponseEnvelope;
use crate::services::ai_context_budget::{
    compact_tool_calls_for_context, compact_tools_for_context, enforce_message_budget,
};
use crate::services::query::optional_trimmed_owned;
use pine_ir::ErrorCode;

pub(in crate::handlers::ws_gateway) fn handle_ai_chat_stream(
    state: &AppState,
    token: String,
    request_id: String,
    payload: serde_json::Value,
    out_tx: &mpsc::Sender<OutboundMessage>,
    ai_tasks: Arc<Mutex<HashMap<String, tokio::task::JoinHandle<()>>>>,
) -> tokio::task::JoinHandle<()> {
    let state = state.clone();
    let out_tx = out_tx.clone();
    let cleanup_request_id = request_id.clone();

    tokio::spawn(async move {
        let run = async {
            // Verify JWT
            let user_id = match state.auth().verify_access_token(&token) {
                Ok(claims) => claims.sub,
                Err(_) => {
                    send_ai_error(&out_tx, &request_id, "Invalid token").await;
                    return;
                }
            };

            let request = match parse_and_validate_ai_request(payload) {
                Ok(req) => req,
                Err(message) => {
                    send_ai_error(&out_tx, &request_id, message).await;
                    return;
                }
            };
            let requested_model = request.model.clone();
            let tools = request.tools.clone();
            let theme_id = request.theme_id.clone();
            let request_messages = request.messages_json();
            let latest_user_text = latest_user_text(&request).unwrap_or_default();
            let token_budget = select_ai_token_budget(AiBudgetSurface::Web, latest_user_text);
            let max_tokens = Some(token_budget.max_output_tokens);
            let context_hash = stable_json_hash(&serde_json::json!({
                "conversation_id": request.conversation_id.clone(),
                "messages": request_messages.clone(),
                "tools": request.tools.clone(),
                "request_id": request_id.clone(),
            }));
            let mut messages = enforce_message_budget(&request_messages);
            let ai_repo = AiRepository::new(state.db().pool().clone());
            let conv_id = match uuid::Uuid::parse_str(&request.conversation_id) {
                Ok(id) => id,
                Err(_) => {
                    send_ai_error(&out_tx, &request_id, "Invalid conversation_id").await;
                    return;
                }
            };
            let is_continuation = request.is_continuation;
            if try_handle_local_ops_route(
                &state,
                user_id,
                &request_id,
                &request,
                &request_messages,
                is_continuation,
                conv_id,
                &context_hash,
                &token_budget,
                &out_tx,
            )
            .await
            {
                return;
            }
            let route =
                match ai_service::resolve_openrouter_route(&state, user_id, Some(&requested_model))
                    .await
                {
                    Ok(route) => route,
                    Err(error) => {
                        record_stream_ai_error(
                            &state,
                            user_id,
                            &request_id,
                            Some(conv_id),
                            Some(&context_hash),
                            &requested_model,
                            error.code.as_str(),
                            &error.message,
                            Some(&token_budget),
                            None,
                        )
                        .await;
                        send_ai_error(&out_tx, &request_id, error.message).await;
                        return;
                    }
                };
            let ai_token = route.token;
            let model = route.model;
            if let Err(error) = ai_service::ensure_conversation(&state, user_id, conv_id).await {
                send_ai_error(&out_tx, &request_id, error.message).await;
                return;
            }

            save_initial_chat_messages(
                &ai_repo,
                conv_id,
                user_id,
                &request_messages,
                is_continuation,
            )
            .await;

            let http = Client::new();
            const MAX_ROUNDS: usize = 6;

            for _round in 0..MAX_ROUNDS {
                let outbound_messages = enforce_message_budget(&messages);
                let started_at = Instant::now();
                tracing::info!(
                    "[ai] round {_round} start, messages={} budgeted_messages={}",
                    messages.len(),
                    outbound_messages.len()
                );
                let stream = match stream_openrouter_round(
                    &http,
                    &ai_token,
                    &model,
                    &outbound_messages,
                    &tools,
                    max_tokens,
                    &out_tx,
                    &request_id,
                )
                .await
                {
                    Ok(stream) => stream,
                    Err(message) => {
                        let error_code = openrouter_stream_error_code(&message);
                        record_stream_ai_error(
                            &state,
                            user_id,
                            &request_id,
                            Some(conv_id),
                            Some(&context_hash),
                            &model,
                            &error_code,
                            &message,
                            Some(&token_budget),
                            Some(started_at.elapsed().as_millis() as i64),
                        )
                        .await;
                        send_ai_error(&out_tx, &request_id, message).await;
                        return;
                    }
                };
                let full_content = stream.full_content;
                let tool_calls_buf = stream.tool_calls;
                let provider_usage = stream.usage;
                let usage_ledger = record_stream_ai_run(
                    &state,
                    user_id,
                    &request_id,
                    conv_id,
                    &context_hash,
                    &model,
                    "succeeded",
                    provider_usage.as_ref(),
                    Some(&full_content),
                    tool_calls_buf.len(),
                    Some(&token_budget),
                    Some(started_at.elapsed().as_millis() as i64),
                    None,
                    None,
                )
                .await;
                let assistant_context_content = if tool_calls_buf.is_empty() {
                    full_content.clone()
                } else {
                    String::new()
                };
                let compact_tool_calls = compact_tool_calls_for_context(&tool_calls_buf);

                save_assistant_message(
                    &ai_repo,
                    conv_id,
                    user_id,
                    &assistant_context_content,
                    &compact_tool_calls,
                )
                .await;
                let _ = ai_repo.touch_conversation(conv_id).await;

                // No tool calls: streaming is done.
                if tool_calls_buf.is_empty() {
                    let _ = out_tx
                        .send(OutboundMessage::new(
                            serde_json::json!({
                                "type": "ai_done",
                                "request_id": request_id,
                                "envelope": AiResponseEnvelope::text(
                                    &full_content,
                                    usage_ledger.as_ref()
                                )
                            }),
                            "ai_chat",
                            "request",
                            None,
                        ))
                        .await;
                    return;
                }

                // Split tools: backend-handled vs frontend-only
                let (frontend_tcs, backend_tcs): (Vec<_>, Vec<_>) =
                    tool_calls_buf.iter().partition(|tc| {
                        let name = tc
                            .get("function")
                            .and_then(|f| f.get("name"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        is_frontend_tool(name)
                    });

                // Add assistant message to context
                messages.push(serde_json::json!({
                    "role": "assistant",
                    "content": assistant_context_content,
                    "tool_calls": serde_json::json!(compact_tool_calls.clone()),
                }));

                // Execute backend tools immediately
                for tc in &backend_tcs {
                    let tc_id = tc
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let fn_name = tc
                        .get("function")
                        .and_then(|f| f.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let args_str = tc
                        .get("function")
                        .and_then(|f| f.get("arguments"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("{}");
                    let args: serde_json::Value =
                        serde_json::from_str(args_str).unwrap_or(serde_json::json!({}));

                    let (tool_text, images, tables) =
                        execute_tool(&fn_name, &args, theme_id.as_deref()).await;

                    save_tool_message(
                        &ai_repo, conv_id, user_id, &tool_text, &images, &tables, &tc_id, &fn_name,
                    )
                    .await;

                    let _ = out_tx
                        .send(OutboundMessage::new(
                            serde_json::json!({
                                "type": "ai_tool_result",
                                "request_id": request_id,
                                "tool_call_id": tc_id,
                                "tool_name": fn_name,
                                "content": tool_text,
                                "images": images,
                                "tables": tables,
                            }),
                            "ai_chat",
                            "request",
                            None,
                        ))
                        .await;

                    messages.push(serde_json::json!({
                        "role": "tool",
                        "tool_call_id": tc_id,
                        "name": fn_name,
                        "content": tool_text,
                    }));
                }

                if !frontend_tcs.is_empty() {
                    // Hand off to frontend: send tool_calls + current context so frontend
                    // can execute locally and start a new ai_chat round with results appended
                    let _ = out_tx
                        .send(OutboundMessage::new(
                            serde_json::json!({
                                "type": "ai_tool_calls",
                                "request_id": request_id,
                                "tool_calls": serde_json::json!(tool_calls_buf),
                                "needs_frontend": true,
                                "messages_so_far": enforce_message_budget(&messages),
                                "model": model,
                                "tools": compact_tools_for_context(&tools),
                            }),
                            "ai_chat",
                            "request",
                            None,
                        ))
                        .await;
                    return; // Frontend will continue
                }

                // All backend tools done, notify frontend and loop
                let _ = out_tx.send(OutboundMessage::new(
                serde_json::json!({"type": "ai_tool_calls", "request_id": request_id, "tool_calls": serde_json::json!(compact_tool_calls), "needs_frontend": false}),
                "ai_chat", "request", None,
            )).await;
                // Loop continues with updated messages for the next round.
            }

            // Hit max rounds
            let _ = out_tx
                .send(OutboundMessage::new(
                    serde_json::json!({
                        "type": "ai_done",
                        "request_id": request_id,
                        "envelope": AiResponseEnvelope::text(
                            "Max AI tool rounds reached.",
                            None
                        )
                    }),
                    "ai_chat",
                    "request",
                    None,
                ))
                .await;
        };

        run.await;
        ai_tasks.lock().await.remove(&cleanup_request_id);
    })
}

fn latest_user_text(request: &crate::handlers::ai_contract::AiChatRequest) -> Option<&str> {
    request
        .messages
        .iter()
        .rev()
        .find(|message| message.role == "user")
        .and_then(|message| message.content.as_deref())
}

async fn record_stream_ai_run(
    state: &AppState,
    user_id: uuid::Uuid,
    request_id: &str,
    conversation_id: uuid::Uuid,
    context_hash: &str,
    model: &str,
    status: &str,
    provider_usage: Option<&serde_json::Value>,
    response_text: Option<&str>,
    tool_call_count: usize,
    token_budget: Option<&AiTokenBudget>,
    latency_ms: Option<i64>,
    error_code: Option<&str>,
    error: Option<&str>,
) -> Option<serde_json::Value> {
    let safety_flags = serde_json::json!([]);
    match record_ai_gateway_run(
        state,
        AiGatewayRunLog {
            user_id,
            surface: "web",
            task: "answer",
            provider: "openrouter",
            model: Some(model),
            request_id: Some(request_id),
            conversation_id: Some(conversation_id),
            context_hash: Some(context_hash),
            source: "websocket_stream",
            status,
            intent_mode: None,
            proposed_capability_id: None,
            requires_confirmation: false,
            safety_flags: &safety_flags,
            provider_usage,
            response_text,
            tool_call_count,
            token_budget,
            latency_ms,
            error_code,
            error,
            redacted_preview: response_text.or(error),
        },
    )
    .await
    {
        Ok(usage_ledger) => Some(usage_ledger),
        Err(error) => {
            tracing::warn!(error = %error.message, "failed to record websocket AI gateway run");
            None
        }
    }
}

async fn record_stream_ai_error(
    state: &AppState,
    user_id: uuid::Uuid,
    request_id: &str,
    conversation_id: Option<uuid::Uuid>,
    context_hash: Option<&str>,
    model: &str,
    error_code: &str,
    error: &str,
    token_budget: Option<&AiTokenBudget>,
    latency_ms: Option<i64>,
) {
    let Some(conversation_id) = conversation_id else {
        return;
    };
    let context_hash = context_hash.unwrap_or("");
    let preview = truncate_preview(error, 500);
    let _ = record_stream_ai_run(
        state,
        user_id,
        request_id,
        conversation_id,
        context_hash,
        model,
        "failed",
        None,
        Some(preview.as_str()),
        0,
        token_budget,
        latency_ms,
        Some(error_code),
        Some(error),
    )
    .await;
}

fn openrouter_stream_error_code(message: &str) -> String {
    if let Some((status, body)) = message
        .strip_prefix("OpenRouter ")
        .and_then(|rest| rest.split_once(": "))
    {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(body) {
            if let Some(code) = value
                .get("error")
                .and_then(|error| error.get("code"))
                .or_else(|| value.get("code"))
                .and_then(|value| value.as_str())
                .and_then(|value| optional_trimmed_owned(Some(value)))
            {
                return code;
            }
        }
        let status_code = status
            .split_whitespace()
            .next()
            .unwrap_or("error")
            .replace(|ch: char| !ch.is_ascii_alphanumeric(), "_");
        return format!("OPENROUTER_HTTP_{status_code}");
    }
    ErrorCode::ApiInvalidRequest.as_str().to_string()
}

fn truncate_preview(value: &str, max_chars: usize) -> String {
    value.chars().take(max_chars).collect()
}
