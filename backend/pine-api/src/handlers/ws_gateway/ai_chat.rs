use super::*;

async fn send_ai_error(
    out_tx: &mpsc::Sender<OutboundMessage>,
    request_id: &str,
    message: impl Into<String>,
) {
    let _ = out_tx
        .send(OutboundMessage::new(
            serde_json::json!({
                "type": "ai_error",
                "request_id": request_id,
                "message": message.into(),
            }),
            "ai_chat",
            "request",
            None,
        ))
        .await;
}

pub(super) fn handle_ai_chat_stream(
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
            let mut messages = request.messages_json();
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

            // Save user message only on the first round (not on frontend-tool continuation rounds)
            if !is_continuation {
                if let Some(last_user) = messages
                    .iter()
                    .rev()
                    .find(|m| m.get("role").and_then(|r| r.as_str()) == Some("user"))
                {
                    let content = last_user
                        .get("content")
                        .and_then(|c| c.as_str())
                        .unwrap_or("");
                    if let Err(e) = ai_repo
                        .add_message(conv_id, user_id, "user", content, None, None, None)
                        .await
                    {
                        tracing::error!("[ai] failed to save user message: {e}");
                    }
                }
            } else {
                // On continuation rounds, save any trailing tool-role messages sent by the frontend
                for msg in messages.iter().rev() {
                    let role = msg.get("role").and_then(|r| r.as_str()).unwrap_or("");
                    if role != "tool" {
                        break;
                    }
                    let content = msg.get("content").and_then(|c| c.as_str()).unwrap_or("");
                    let tool_call_id = msg.get("tool_call_id").and_then(|v| v.as_str());
                    let name = msg.get("name").and_then(|v| v.as_str());
                    if let Err(e) = ai_repo
                        .add_message(conv_id, user_id, "tool", content, None, tool_call_id, name)
                        .await
                    {
                        tracing::error!("[ai] failed to save frontend tool message: {e}");
                    }
                }
            }

            let http = Client::new();
            const MAX_ROUNDS: usize = 6;

            for _round in 0..MAX_ROUNDS {
                tracing::info!("[ai] round {_round} start, messages={}", messages.len());
                // Build request body
                let mut body = serde_json::json!({
                    "model": model,
                    "messages": messages,
                    "stream": true,
                });
                if let Some(ref t) = tools {
                    body["tools"] = t.clone();
                    body["tool_choice"] = serde_json::json!("auto");
                }

                let or_resp = match http
                    .post("https://openrouter.ai/api/v1/chat/completions")
                    .bearer_auth(&ai_token)
                    .header("HTTP-Referer", "https://pine-terminal.app")
                    .header("X-Title", "Pine Terminal")
                    .json(&body)
                    .send()
                    .await
                {
                    Ok(r) => r,
                    Err(e) => {
                        send_ai_error(&out_tx, &request_id, e.to_string()).await;
                        return;
                    }
                };

                if !or_resp.status().is_success() {
                    let status = or_resp.status();
                    let body_text = or_resp.text().await.unwrap_or_default();
                    send_ai_error(
                        &out_tx,
                        &request_id,
                        format!("OpenRouter {status}: {body_text}"),
                    )
                    .await;
                    return;
                }

                // Stream SSE
                let mut full_content = String::new();
                let mut tool_calls_buf: Vec<serde_json::Value> = Vec::new();
                let mut text_buf = String::new();

                use futures_util::StreamExt;
                let mut byte_stream = or_resp.bytes_stream();
                while let Some(chunk) = byte_stream.next().await {
                    let Ok(bytes) = chunk else { break };
                    let text = String::from_utf8_lossy(&bytes);
                    text_buf.push_str(&text);
                    while let Some(pos) = text_buf.find('\n') {
                        let line = text_buf[..pos].trim_end_matches('\r').to_string();
                        text_buf = text_buf[pos + 1..].to_string();
                        let Some(data) = line.strip_prefix("data: ") else {
                            continue;
                        };
                        let data = data.trim();
                        if data == "[DONE]" {
                            continue;
                        }
                        let Ok(val) = serde_json::from_str::<serde_json::Value>(data) else {
                            continue;
                        };
                        let Some(delta) = val
                            .get("choices")
                            .and_then(|c| c.get(0))
                            .and_then(|c| c.get("delta"))
                        else {
                            continue;
                        };

                        if let Some(content) = delta.get("content").and_then(|c| c.as_str()) {
                            if !content.is_empty() {
                                full_content.push_str(content);
                                let _ = out_tx.send(OutboundMessage::new(
                                serde_json::json!({"type": "ai_chunk", "request_id": request_id, "delta": content}),
                                "ai_chat", "request", None,
                            )).await;
                            }
                        }
                        if let Some(arr) = delta.get("tool_calls").and_then(|tc| tc.as_array()) {
                            for item in arr {
                                let idx = item.get("index").and_then(|i| i.as_u64()).unwrap_or(0)
                                    as usize;
                                while tool_calls_buf.len() <= idx {
                                    tool_calls_buf.push(serde_json::json!({"id":"","type":"function","function":{"name":"","arguments":""}}));
                                }
                                if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                                    tool_calls_buf[idx]["id"] = serde_json::json!(id);
                                }
                                if let Some(fn_obj) = item.get("function") {
                                    if let Some(name) = fn_obj
                                        .get("name")
                                        .and_then(|v| v.as_str())
                                        .filter(|s| !s.is_empty())
                                    {
                                        let cur = tool_calls_buf[idx]["function"]["name"]
                                            .as_str()
                                            .unwrap_or("")
                                            .to_string();
                                        tool_calls_buf[idx]["function"]["name"] =
                                            serde_json::json!(format!("{cur}{name}"));
                                    }
                                    if let Some(args) =
                                        fn_obj.get("arguments").and_then(|v| v.as_str())
                                    {
                                        let cur = tool_calls_buf[idx]["function"]["arguments"]
                                            .as_str()
                                            .unwrap_or("")
                                            .to_string();
                                        tool_calls_buf[idx]["function"]["arguments"] =
                                            serde_json::json!(format!("{cur}{args}"));
                                    }
                                }
                            }
                        }
                    }
                }

                // Save assistant message
                let tool_calls_json = if tool_calls_buf.is_empty() {
                    None
                } else {
                    Some(serde_json::json!(tool_calls_buf))
                };
                if let Err(e) = ai_repo
                    .add_message(
                        conv_id,
                        user_id,
                        "assistant",
                        &full_content,
                        tool_calls_json.as_ref(),
                        None,
                        None,
                    )
                    .await
                {
                    tracing::error!("[ai] failed to save assistant message: {e}");
                }
                let _ = ai_repo.touch_conversation(conv_id).await;

                // No tool calls РІвЂ вЂ™ done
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
                let frontend_tool_names = [
                    "set_code",
                    "run_backtest",
                    "get_current_code",
                    "get_backtest_results",
                    "get_trades",
                    "create_plan",
                    "update_plan",
                ];
                let (frontend_tcs, backend_tcs): (Vec<_>, Vec<_>) =
                    tool_calls_buf.iter().partition(|tc| {
                        let name = tc
                            .get("function")
                            .and_then(|f| f.get("name"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        frontend_tool_names.contains(&name)
                    });

                // Add assistant message to context
                messages.push(serde_json::json!({
                    "role": "assistant",
                    "content": full_content,
                    "tool_calls": serde_json::json!(tool_calls_buf),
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

                    let metadata = if !images.is_empty() || !tables.is_empty() {
                        Some(serde_json::json!({"_images": images, "_tables": tables}))
                    } else {
                        None
                    };
                    if let Err(e) = ai_repo
                        .add_message(
                            conv_id,
                            user_id,
                            "tool",
                            &tool_text,
                            metadata.as_ref(),
                            Some(&tc_id),
                            Some(&fn_name),
                        )
                        .await
                    {
                        tracing::error!("[ai] failed to save tool message {tc_id}: {e}");
                    }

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
                                "messages_so_far": messages,
                                "model": model,
                                "tools": tools,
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
                serde_json::json!({"type": "ai_tool_calls", "request_id": request_id, "tool_calls": serde_json::json!(tool_calls_buf), "needs_frontend": false}),
                "ai_chat", "request", None,
            )).await;
                // Loop continues РІвЂ вЂ™ next round with updated messages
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
