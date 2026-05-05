use super::super::errors::send_ai_error;
use super::frontend_tools::is_frontend_tool;
use super::openrouter::stream_openrouter_round;
use super::persistence::{save_assistant_message, save_initial_chat_messages, save_tool_message};
use super::*;
use crate::services::ai_context_budget::{
    compact_tool_calls_for_context, compact_tools_for_context, enforce_message_budget,
};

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

            // Get OpenRouter token
            let user_repo = UserRepository::new(state.db().pool().clone());
            let profile = match user_repo.get_profile(user_id).await {
                Ok(p) => p,
                Err(e) => {
                    send_ai_error(&out_tx, &request_id, e.to_string()).await;
                    return;
                }
            };
            let Some(ai_token) = profile.as_ref().and_then(|p| {
                p.settings
                    .get("ai")
                    .and_then(|a| a.get("openrouter_token"))
                    .and_then(|t| t.as_str())
                    .map(|s| s.to_string())
            }) else {
                send_ai_error(&out_tx, &request_id, "OpenRouter token not configured").await;
                return;
            };

            let request = match parse_and_validate_ai_request(payload) {
                Ok(req) => req,
                Err(message) => {
                    send_ai_error(&out_tx, &request_id, message).await;
                    return;
                }
            };
            let model = request.model.clone();
            let tools = request.tools.clone();
            let max_tokens = request.max_tokens;
            let request_messages = request.messages_json();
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
            match ai_repo.get_conversation(user_id, conv_id).await {
                Ok(Some(_)) => {}
                Ok(None) => {
                    send_ai_error(&out_tx, &request_id, "Conversation not found").await;
                    return;
                }
                Err(e) => {
                    send_ai_error(&out_tx, &request_id, e.to_string()).await;
                    return;
                }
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
                        send_ai_error(&out_tx, &request_id, message).await;
                        return;
                    }
                };
                let full_content = stream.full_content;
                let tool_calls_buf = stream.tool_calls;
                let compact_tool_calls = compact_tool_calls_for_context(&tool_calls_buf);

                save_assistant_message(
                    &ai_repo,
                    conv_id,
                    user_id,
                    &full_content,
                    &compact_tool_calls,
                )
                .await;
                let _ = ai_repo.touch_conversation(conv_id).await;

                // No tool calls: streaming is done.
                if tool_calls_buf.is_empty() {
                    let _ = out_tx
                        .send(OutboundMessage::new(
                            serde_json::json!({"type": "ai_done", "request_id": request_id}),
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
                    "content": full_content,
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

                    let (tool_text, images, tables) = execute_tool(&fn_name, &args).await;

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
                    serde_json::json!({"type": "ai_done", "request_id": request_id}),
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
