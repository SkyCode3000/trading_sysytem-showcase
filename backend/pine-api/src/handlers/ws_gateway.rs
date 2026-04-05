//! WebSocket gateway (multiplex realtime + app events)

use std::collections::{hash_map::DefaultHasher, HashMap};
use std::hash::{Hash, Hasher};
use std::sync::Arc;
use std::time::Instant;

use crate::handlers::ai_contract::parse_and_validate_ai_request;
use crate::handlers::sandbox::{execute_python, execute_web_fetch, execute_web_search};
use crate::handlers::ws::build_ws_envelope;
use crate::repositories::ai_repo::AiRepository;
use crate::repositories::user_repo::UserRepository;
use crate::state::AppState;
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    response::IntoResponse,
};
use metrics::{counter, histogram};
use reqwest::Client;
use serde::Deserialize;
use tokio::sync::{broadcast, mpsc, oneshot, Mutex};

#[derive(Debug, Deserialize)]
pub struct WsGatewayQuery {
    #[serde(default)]
    pub token: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum WsGatewayRequest {
    Subscribe {
        channel: String,
        #[serde(default)]
        session_id: Option<String>,
        #[serde(default)]
        token: Option<String>,
    },
    Unsubscribe {
        channel: String,
        #[serde(default)]
        session_id: Option<String>,
    },
    AiChat {
        token: String,
        request_id: String,
        payload: serde_json::Value,
    },
    CancelAiChat {
        request_id: String,
    },
    Ping,
}

struct SubscriptionHandle {
    shutdown: oneshot::Sender<()>,
    _task: tokio::task::JoinHandle<()>,
    cleanup: Option<Box<dyn FnOnce() + Send>>,
}

impl SubscriptionHandle {
    fn close(self) {
        let _ = self.shutdown.send(());
        if let Some(cleanup) = self.cleanup {
            cleanup();
        }
    }
}

struct OutboundMessage {
    value: serde_json::Value,
    channel: &'static str,
    target_kind: &'static str,
    target_id: Option<String>,
    enqueued_at: Instant,
}

impl OutboundMessage {
    fn new(
        value: serde_json::Value,
        channel: &'static str,
        target_kind: &'static str,
        target_id: Option<String>,
    ) -> Self {
        Self {
            value,
            channel,
            target_kind,
            target_id,
            enqueued_at: Instant::now(),
        }
    }
}

fn hash_label(value: &str) -> String {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn record_ws_send(
    channel: &'static str,
    target_kind: &'static str,
    target_id: Option<String>,
    lag_secs: f64,
) {
    let target_id = target_id.unwrap_or_else(|| "none".to_string());
    counter!(
        "ws_gateway_messages_total",
        "channel" => channel,
        "target_kind" => target_kind,
        "target_id" => target_id.clone()
    )
    .increment(1);
    histogram!(
        "ws_gateway_queue_lag_seconds",
        "channel" => channel,
        "target_kind" => target_kind,
        "target_id" => target_id
    )
    .record(lag_secs);
}

fn record_ws_drop(
    channel: &'static str,
    target_kind: &'static str,
    target_id: &str,
    reason: &'static str,
    count: u64,
) {
    let target_id = target_id.to_string();
    counter!(
        "ws_gateway_dropped_total",
        "channel" => channel,
        "target_kind" => target_kind,
        "target_id" => target_id,
        "reason" => reason
    )
    .increment(count);
}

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

pub async fn ws_gateway(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(query): Query<WsGatewayQuery>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| ws_gateway_socket(socket, state, query.token))
}

async fn ws_gateway_socket(mut socket: WebSocket, state: AppState, query_token: Option<String>) {
    let mut seq: u64 = 0;
    let (out_tx, mut out_rx) = mpsc::channel::<OutboundMessage>(1024);
    let mut realtime_subs: HashMap<String, SubscriptionHandle> = HashMap::new();
    let mut app_events_sub: Option<SubscriptionHandle> = None;
    let mut system_monitor_sub: Option<SubscriptionHandle> = None;
    let ai_tasks: Arc<Mutex<HashMap<String, tokio::task::JoinHandle<()>>>> =
        Arc::new(Mutex::new(HashMap::new()));
    counter!("ws_gateway_connections_total", "state" => "opened").increment(1);

    loop {
        tokio::select! {
            msg = socket.recv() => {
                let Some(msg) = msg else { break; };
                match msg {
                    Ok(Message::Text(text)) => {
                        match serde_json::from_str::<WsGatewayRequest>(&text) {
                            Ok(WsGatewayRequest::Ping) => {
                                let _ = send_ws_value(&mut socket, &mut seq, serde_json::json!({"type": "pong"})).await;
                            }
                            Ok(WsGatewayRequest::Subscribe { channel, session_id, token }) => {
                                handle_subscribe(
                                    &state,
                                    &channel,
                                    session_id,
                                    token,
                                    query_token.as_deref(),
                                    &out_tx,
                                    &mut realtime_subs,
                                    &mut app_events_sub,
                                    &mut system_monitor_sub,
                                    &mut socket,
                                    &mut seq,
                                )
                                .await;
                            }
                            Ok(WsGatewayRequest::Unsubscribe { channel, session_id }) => {
                                handle_unsubscribe(
                                    &channel,
                                    session_id,
                                    &mut realtime_subs,
                                    &mut app_events_sub,
                                    &mut system_monitor_sub,
                                    &mut socket,
                                    &mut seq,
                                )
                                .await;
                            }
                            Ok(WsGatewayRequest::AiChat { token, request_id, payload }) => {
                                let handle = handle_ai_chat_stream(
                                    &state,
                                    token,
                                    request_id.clone(),
                                    payload,
                                    &out_tx,
                                    ai_tasks.clone(),
                                );
                                if let Some(old_task) = ai_tasks.lock().await.insert(request_id, handle) {
                                    old_task.abort();
                                }
                            }
                            Ok(WsGatewayRequest::CancelAiChat { request_id }) => {
                                if let Some(task) = ai_tasks.lock().await.remove(&request_id) {
                                    task.abort();
                                }
                            }
                            Err(err) => {
                                let _ = send_ws_value(
                                    &mut socket,
                                    &mut seq,
                                    serde_json::json!({"type": "error", "message": format!("Invalid request: {err}")}),
                                )
                                .await;
                            }
                        }
                    }
                    Ok(Message::Ping(payload)) => {
                        let _ = socket.send(Message::Pong(payload)).await;
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
            }
            outgoing = out_rx.recv() => {
                let Some(message) = outgoing else { break; };
                if send_ws_message(&mut socket, &mut seq, message).await.is_err() {
                    break;
                }
            }
        }
    }

    for (_, handle) in realtime_subs.drain() {
        handle.close();
    }
    if let Some(handle) = app_events_sub {
        handle.close();
    }
    if let Some(handle) = system_monitor_sub {
        handle.close();
    }
    for (_, task) in ai_tasks.lock().await.drain() {
        task.abort();
    }
    counter!("ws_gateway_connections_total", "state" => "closed").increment(1);
}

fn handle_ai_chat_stream(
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

                // No tool calls → done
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
                // Loop continues → next round with updated messages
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

async fn execute_tool(
    name: &str,
    args: &serde_json::Value,
) -> (String, Vec<String>, Vec<serde_json::Value>) {
    match name {
        "run_python" => {
            let code = args.get("code").and_then(|v| v.as_str()).unwrap_or("");
            let timeout = args
                .get("timeout_secs")
                .and_then(|v| v.as_u64())
                .unwrap_or(30);
            if code.is_empty() {
                return ("Error: no code provided".into(), vec![], vec![]);
            }
            let res = execute_python(code, timeout).await;
            let mut text = res.stdout.clone();
            if let Some(e) = &res.error {
                text = format!("Error: {e}");
            } else if !res.stderr.is_empty() {
                text = format!("{text}\n\nSTDERR:\n{}", res.stderr);
            }
            if text.is_empty() {
                text = "(no output)".into();
            }
            let tables: Vec<serde_json::Value> = res
                .tables
                .iter()
                .filter_map(|t| serde_json::to_value(t).ok())
                .collect();
            (text, res.images, tables)
        }
        "web_search" => {
            let query = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let num = args
                .get("num_results")
                .and_then(|v| v.as_u64())
                .unwrap_or(5) as usize;
            if query.is_empty() {
                return ("Error: no query provided".into(), vec![], vec![]);
            }
            let res = execute_web_search(query, num).await;
            let text = if let Some(e) = res.error {
                format!("Search error: {e}")
            } else if res.results.is_empty() {
                "No results found.".into()
            } else {
                res.results
                    .iter()
                    .enumerate()
                    .map(|(i, r)| {
                        format!("{}. **{}**\n   {}\n   {}", i + 1, r.title, r.url, r.snippet)
                    })
                    .collect::<Vec<_>>()
                    .join("\n\n")
            };
            (text, vec![], vec![])
        }
        "fetch_url" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("");
            if url.is_empty() {
                return ("Error: no URL provided".into(), vec![], vec![]);
            }
            let res = execute_web_fetch(url, None).await;
            let text = if let Some(e) = res.error {
                format!("Fetch error: {e}")
            } else {
                let content = if res.content.len() > 50000 {
                    &res.content[..50000]
                } else {
                    &res.content
                };
                format!(
                    "Status: {}\nContent-Type: {}\n\n{}",
                    res.status,
                    res.content_type.as_deref().unwrap_or("unknown"),
                    content
                )
            };
            (text, vec![], vec![])
        }
        _ => (format!("Unknown tool: {name}"), vec![], vec![]),
    }
}

async fn handle_subscribe(
    state: &AppState,
    channel: &str,
    session_id: Option<String>,
    token: Option<String>,
    query_token: Option<&str>,
    out_tx: &mpsc::Sender<OutboundMessage>,
    realtime_subs: &mut HashMap<String, SubscriptionHandle>,
    app_events_sub: &mut Option<SubscriptionHandle>,
    system_monitor_sub: &mut Option<SubscriptionHandle>,
    socket: &mut WebSocket,
    seq: &mut u64,
) {
    match channel {
        "realtime" => {
            let Some(session_id) = session_id else {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "session_id is required", "channel": "realtime"}),
                )
                .await;
                return;
            };
            if realtime_subs.contains_key(&session_id) {
                return;
            }
            let Some(sender) = state.realtime_session_sender(&session_id).await else {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "Realtime session not found", "channel": "realtime", "session_id": session_id}),
                )
                .await;
                return;
            };
            let target_id = hash_label(&session_id);

            if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
                let _ = out_tx
                    .send(OutboundMessage::new(
                        serde_json::json!({
                            "type": "snapshot",
                            "session_id": session_id,
                            "snapshot": snapshot
                        }),
                        "realtime",
                        "session",
                        Some(target_id.clone()),
                    ))
                    .await;
            }

            let mut rx = sender.subscribe();
            let (shutdown_tx, mut shutdown_rx) = oneshot::channel();
            let tx = out_tx.clone();
            let target_id_clone = target_id.clone();
            let task = tokio::spawn(async move {
                loop {
                    tokio::select! {
                        _ = &mut shutdown_rx => break,
                        recv = rx.recv() => {
                            match recv {
                                Ok(value) => {
                                    match tx.try_send(OutboundMessage::new(
                                        value,
                                        "realtime",
                                        "session",
                                        Some(target_id_clone.clone()),
                                    )) {
                                        Ok(_) => {}
                                        Err(mpsc::error::TrySendError::Closed(_)) => break,
                                        Err(mpsc::error::TrySendError::Full(_)) => {
                                            record_ws_drop("realtime", "session", &target_id_clone, "queue_full", 1);
                                            continue;
                                        }
                                    }
                                }
                                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                                    record_ws_drop("realtime", "session", &target_id_clone, "broadcast_lag", skipped as u64);
                                    continue;
                                }
                                Err(broadcast::error::RecvError::Closed) => break,
                            }
                        }
                    }
                }
            });
            realtime_subs.insert(
                session_id,
                SubscriptionHandle {
                    shutdown: shutdown_tx,
                    _task: task,
                    cleanup: None,
                },
            );
        }
        "app_events" => {
            let token = token
                .or_else(|| query_token.map(|value| value.to_string()))
                .unwrap_or_default();
            if token.trim().is_empty() {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "token is required", "channel": "app_events"}),
                )
                .await;
                return;
            }
            let claims = match state.auth().verify_access_token(&token) {
                Ok(claims) => claims,
                Err(_) => {
                    let _ = send_ws_value(
                        socket,
                        seq,
                        serde_json::json!({"type": "error", "message": "Invalid token", "channel": "app_events"}),
                    )
                    .await;
                    return;
                }
            };
            let user_id = claims.sub;
            let user_id_str = user_id.to_string();
            let target_id = hash_label(&user_id_str);

            if let Some(handle) = app_events_sub.take() {
                handle.close();
            }

            let mut rx = state.events().subscribe();
            let (shutdown_tx, mut shutdown_rx) = oneshot::channel();
            let tx = out_tx.clone();
            let target_id_clone = target_id.clone();
            let task = tokio::spawn(async move {
                loop {
                    tokio::select! {
                        _ = &mut shutdown_rx => break,
                        event = rx.recv() => {
                            match event {
                                Ok(event) => {
                                    if event.user_id != user_id {
                                        continue;
                                    }
                                    if let Ok(payload) = serde_json::to_value(&event.payload) {
                                        match tx.try_send(OutboundMessage::new(
                                            payload,
                                            "app_events",
                                            "user",
                                            Some(target_id_clone.clone()),
                                        )) {
                                            Ok(_) => {}
                                            Err(mpsc::error::TrySendError::Closed(_)) => break,
                                            Err(mpsc::error::TrySendError::Full(_)) => {
                                                record_ws_drop("app_events", "user", &target_id_clone, "queue_full", 1);
                                                continue;
                                            }
                                        }
                                    }
                                }
                                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                                    record_ws_drop("app_events", "user", &target_id_clone, "broadcast_lag", skipped as u64);
                                    continue;
                                }
                                Err(broadcast::error::RecvError::Closed) => break,
                            }
                        }
                    }
                }
            });
            *app_events_sub = Some(SubscriptionHandle {
                shutdown: shutdown_tx,
                _task: task,
                cleanup: None,
            });
        }
        "system_monitor" => {
            let token = token
                .or_else(|| query_token.map(|value| value.to_string()))
                .unwrap_or_default();
            if token.trim().is_empty() {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "token is required", "channel": "system_monitor"}),
                )
                .await;
                return;
            }
            let claims = match state.auth().verify_access_token(&token) {
                Ok(claims) => claims,
                Err(_) => {
                    let _ = send_ws_value(
                        socket,
                        seq,
                        serde_json::json!({"type": "error", "message": "Invalid token", "channel": "system_monitor"}),
                    )
                    .await;
                    return;
                }
            };
            let user_id = claims.sub;
            let user_id_str = user_id.to_string();
            let target_id = hash_label(&user_id_str);

            if let Some(handle) = system_monitor_sub.take() {
                handle.close();
            }

            state.system_monitor().register_subscriber();
            let snapshot = state.system_monitor().snapshot().await;
            let _ = out_tx
                .send(OutboundMessage::new(
                    serde_json::json!({
                        "type": "system_monitor_snapshot",
                        "snapshot": snapshot,
                    }),
                    "system_monitor",
                    "user",
                    Some(target_id.clone()),
                ))
                .await;

            let mut rx = state.system_monitor().subscribe();
            let (shutdown_tx, mut shutdown_rx) = oneshot::channel();
            let tx = out_tx.clone();
            let target_id_clone = target_id.clone();
            let task = tokio::spawn(async move {
                loop {
                    tokio::select! {
                        _ = &mut shutdown_rx => break,
                        update = rx.recv() => {
                            match update {
                                Ok(sample) => {
                                    match tx.try_send(OutboundMessage::new(
                                        serde_json::json!({
                                            "type": "system_monitor_update",
                                            "sample": sample,
                                        }),
                                        "system_monitor",
                                        "user",
                                        Some(target_id_clone.clone()),
                                    )) {
                                        Ok(_) => {}
                                        Err(mpsc::error::TrySendError::Closed(_)) => break,
                                        Err(mpsc::error::TrySendError::Full(_)) => {
                                            record_ws_drop("system_monitor", "user", &target_id_clone, "queue_full", 1);
                                            continue;
                                        }
                                    }
                                }
                                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                                    record_ws_drop("system_monitor", "user", &target_id_clone, "broadcast_lag", skipped as u64);
                                    continue;
                                }
                                Err(broadcast::error::RecvError::Closed) => break,
                            }
                        }
                    }
                }
            });
            let service = state.system_monitor().clone();
            *system_monitor_sub = Some(SubscriptionHandle {
                shutdown: shutdown_tx,
                _task: task,
                cleanup: Some(Box::new(move || service.unregister_subscriber())),
            });
        }
        _ => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "Unknown channel", "channel": channel}),
            )
            .await;
        }
    }
}

async fn handle_unsubscribe(
    channel: &str,
    session_id: Option<String>,
    realtime_subs: &mut HashMap<String, SubscriptionHandle>,
    app_events_sub: &mut Option<SubscriptionHandle>,
    system_monitor_sub: &mut Option<SubscriptionHandle>,
    socket: &mut WebSocket,
    seq: &mut u64,
) {
    match channel {
        "realtime" => {
            let Some(session_id) = session_id else {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "session_id is required", "channel": "realtime"}),
                )
                .await;
                return;
            };
            if let Some(handle) = realtime_subs.remove(&session_id) {
                handle.close();
            }
        }
        "app_events" => {
            if let Some(handle) = app_events_sub.take() {
                handle.close();
            }
        }
        "system_monitor" => {
            if let Some(handle) = system_monitor_sub.take() {
                handle.close();
            }
        }
        _ => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "Unknown channel", "channel": channel}),
            )
            .await;
        }
    }
}

async fn send_ws_value(
    socket: &mut WebSocket,
    seq: &mut u64,
    value: serde_json::Value,
) -> Result<(), ()> {
    let value = build_ws_envelope(value, seq);
    let Ok(text) = serde_json::to_string(&value) else {
        return Err(());
    };
    socket.send(Message::Text(text)).await.map_err(|_| ())
}

async fn send_ws_message(
    socket: &mut WebSocket,
    seq: &mut u64,
    message: OutboundMessage,
) -> Result<(), ()> {
    let lag = message.enqueued_at.elapsed().as_secs_f64();
    let channel = message.channel;
    let target_kind = message.target_kind;
    let target_id = message.target_id.clone();
    let value = build_ws_envelope(message.value, seq);
    let Ok(text) = serde_json::to_string(&value) else {
        return Err(());
    };
    socket.send(Message::Text(text)).await.map_err(|_| ())?;
    record_ws_send(channel, target_kind, target_id, lag);
    Ok(())
}
