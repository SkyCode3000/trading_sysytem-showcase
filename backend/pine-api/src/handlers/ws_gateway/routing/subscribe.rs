use super::*;

pub(in crate::handlers::ws_gateway) async fn handle_subscribe(
    state: &AppState,
    channel: &str,
    session_id: Option<String>,
    token: Option<String>,
    query_token: Option<&str>,
    out_tx: &mpsc::Sender<OutboundMessage>,
    realtime_subs: &mut HashMap<String, SubscriptionHandle>,
    app_events_sub: &mut Option<SubscriptionHandle>,
    system_monitor_sub: &mut Option<SubscriptionHandle>,
    server_logs_sub: &mut Option<SubscriptionHandle>,
    sql_queries_sub: &mut Option<SubscriptionHandle>,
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
            let user = match state.user_repo().get_by_id(user_id).await {
                Ok(Some(user)) if user.status == "active" || user.status == "system" => user,
                Ok(_) => {
                    let _ = send_ws_value(
                        socket,
                        seq,
                        serde_json::json!({"type": "error", "message": "User account is not active", "channel": "system_monitor"}),
                    )
                    .await;
                    return;
                }
                Err(_) => {
                    let _ = send_ws_value(
                        socket,
                        seq,
                        serde_json::json!({"type": "error", "message": "Authorization check failed", "channel": "system_monitor"}),
                    )
                    .await;
                    return;
                }
            };
            let snapshot = match state.authorization_repo().snapshot_for_user(user.id).await {
                Ok(snapshot) => snapshot,
                Err(_) => {
                    let _ = send_ws_value(
                        socket,
                        seq,
                        serde_json::json!({"type": "error", "message": "Authorization check failed", "channel": "system_monitor"}),
                    )
                    .await;
                    return;
                }
            };
            if !snapshot.has_permission(crate::authorization::permissions::SYSTEM_READ) {
                let _ = send_ws_value(
                    socket,
                    seq,
                    serde_json::json!({"type": "error", "message": "Missing permission 'system.read'", "channel": "system_monitor"}),
                )
                .await;
                return;
            }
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
        "server_logs" => {
            let token = token
                .or_else(|| query_token.map(|value| value.to_string()))
                .unwrap_or_default();
            let Some(user_id) =
                authorize_system_read(state, &token, "server_logs", socket, seq).await
            else {
                return;
            };
            let user_id_str = user_id.to_string();
            let target_id = hash_label(&user_id_str);

            if let Some(handle) = server_logs_sub.take() {
                handle.close();
            }

            let snapshot = state.observability().server_logs_snapshot();
            let _ = out_tx
                .send(OutboundMessage::new(
                    serde_json::json!({
                        "type": "server_logs_snapshot",
                        "snapshot": snapshot,
                    }),
                    "server_logs",
                    "user",
                    Some(target_id.clone()),
                ))
                .await;

            let mut rx = state.observability().subscribe_server_logs();
            let (shutdown_tx, mut shutdown_rx) = oneshot::channel();
            let tx = out_tx.clone();
            let target_id_clone = target_id.clone();
            let task = tokio::spawn(async move {
                loop {
                    tokio::select! {
                        _ = &mut shutdown_rx => break,
                        update = rx.recv() => {
                            match update {
                                Ok(entry) => {
                                    match tx.try_send(OutboundMessage::new(
                                        serde_json::json!({
                                            "type": "server_log_entry",
                                            "entry": entry,
                                        }),
                                        "server_logs",
                                        "user",
                                        Some(target_id_clone.clone()),
                                    )) {
                                        Ok(_) => {}
                                        Err(mpsc::error::TrySendError::Closed(_)) => break,
                                        Err(mpsc::error::TrySendError::Full(_)) => {
                                            record_ws_drop("server_logs", "user", &target_id_clone, "queue_full", 1);
                                            continue;
                                        }
                                    }
                                }
                                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                                    record_ws_drop("server_logs", "user", &target_id_clone, "broadcast_lag", skipped as u64);
                                    continue;
                                }
                                Err(broadcast::error::RecvError::Closed) => break,
                            }
                        }
                    }
                }
            });
            *server_logs_sub = Some(SubscriptionHandle {
                shutdown: shutdown_tx,
                _task: task,
                cleanup: None,
            });
        }
        "sql_queries" => {
            let token = token
                .or_else(|| query_token.map(|value| value.to_string()))
                .unwrap_or_default();
            let Some(user_id) =
                authorize_system_read(state, &token, "sql_queries", socket, seq).await
            else {
                return;
            };
            let user_id_str = user_id.to_string();
            let target_id = hash_label(&user_id_str);

            if let Some(handle) = sql_queries_sub.take() {
                handle.close();
            }

            let snapshot = state.observability().sql_queries_snapshot();
            let _ = out_tx
                .send(OutboundMessage::new(
                    serde_json::json!({
                        "type": "sql_queries_snapshot",
                        "snapshot": snapshot,
                    }),
                    "sql_queries",
                    "user",
                    Some(target_id.clone()),
                ))
                .await;

            let mut rx = state.observability().subscribe_sql_queries();
            let (shutdown_tx, mut shutdown_rx) = oneshot::channel();
            let tx = out_tx.clone();
            let target_id_clone = target_id.clone();
            let task = tokio::spawn(async move {
                loop {
                    tokio::select! {
                        _ = &mut shutdown_rx => break,
                        update = rx.recv() => {
                            match update {
                                Ok(entry) => {
                                    match tx.try_send(OutboundMessage::new(
                                        serde_json::json!({
                                            "type": "sql_query_entry",
                                            "entry": entry,
                                        }),
                                        "sql_queries",
                                        "user",
                                        Some(target_id_clone.clone()),
                                    )) {
                                        Ok(_) => {}
                                        Err(mpsc::error::TrySendError::Closed(_)) => break,
                                        Err(mpsc::error::TrySendError::Full(_)) => {
                                            record_ws_drop("sql_queries", "user", &target_id_clone, "queue_full", 1);
                                            continue;
                                        }
                                    }
                                }
                                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                                    record_ws_drop("sql_queries", "user", &target_id_clone, "broadcast_lag", skipped as u64);
                                    continue;
                                }
                                Err(broadcast::error::RecvError::Closed) => break,
                            }
                        }
                    }
                }
            });
            *sql_queries_sub = Some(SubscriptionHandle {
                shutdown: shutdown_tx,
                _task: task,
                cleanup: None,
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

async fn authorize_system_read(
    state: &AppState,
    token: &str,
    channel: &'static str,
    socket: &mut WebSocket,
    seq: &mut u64,
) -> Option<uuid::Uuid> {
    if token.trim().is_empty() {
        let _ = send_ws_value(
            socket,
            seq,
            serde_json::json!({"type": "error", "message": "token is required", "channel": channel}),
        )
        .await;
        return None;
    }
    let claims = match state.auth().verify_access_token(token) {
        Ok(claims) => claims,
        Err(_) => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "Invalid token", "channel": channel}),
            )
            .await;
            return None;
        }
    };
    let user = match state.user_repo().get_by_id(claims.sub).await {
        Ok(Some(user)) if user.status == "active" || user.status == "system" => user,
        Ok(_) => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "User account is not active", "channel": channel}),
            )
            .await;
            return None;
        }
        Err(_) => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "Authorization check failed", "channel": channel}),
            )
            .await;
            return None;
        }
    };
    let snapshot = match state.authorization_repo().snapshot_for_user(user.id).await {
        Ok(snapshot) => snapshot,
        Err(_) => {
            let _ = send_ws_value(
                socket,
                seq,
                serde_json::json!({"type": "error", "message": "Authorization check failed", "channel": channel}),
            )
            .await;
            return None;
        }
    };
    if !snapshot.has_permission(crate::authorization::permissions::SYSTEM_READ) {
        let _ = send_ws_value(
            socket,
            seq,
            serde_json::json!({"type": "error", "message": "Missing permission 'system.read'", "channel": channel}),
        )
        .await;
        return None;
    }
    Some(user.id)
}
