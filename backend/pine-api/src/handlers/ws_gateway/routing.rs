use super::*;

pub(super) async fn execute_tool(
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

pub(super) async fn handle_subscribe(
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

pub(super) async fn handle_unsubscribe(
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
