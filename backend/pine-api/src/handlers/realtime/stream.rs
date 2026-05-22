use super::*;

/// WebSocket stream for realtime updates
pub async fn realtime_stream(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(session_id): Path<String>,
) -> impl IntoResponse {
    let sender = state.realtime_session_sender(&session_id).await;
    let Some(sender) = sender else {
        return error_response_with_code(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            format!("Realtime session {} not found.", session_id),
            ErrorMetadata::default(),
        )
        .into_response();
    };

    ws.on_upgrade(move |socket| realtime_socket(socket, state, session_id, sender))
}

async fn realtime_socket(
    mut socket: WebSocket,
    state: AppState,
    session_id: String,
    sender: broadcast::Sender<serde_json::Value>,
) {
    let mut rx = sender.subscribe();
    let mut seq: u64 = 0;

    fn to_ws_text(value: serde_json::Value, seq: &mut u64) -> Option<String> {
        let value = build_ws_envelope(value, seq);
        serde_json::to_string(&value).ok()
    }

    if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
        let event = RealtimeWsEvent::Snapshot {
            session_id: session_id.clone(),
            snapshot,
        };
        if let Ok(value) = serde_json::to_value(&event) {
            if let Some(text) = to_ws_text(value, &mut seq) {
                let _ = socket.send(Message::Text(text)).await;
            }
        }
    }

    loop {
        tokio::select! {
            msg = socket.recv() => {
                let Some(msg) = msg else { break; };
                match msg {
                    Ok(Message::Text(text)) => {
                        match serde_json::from_str::<RealtimeWsRequest>(&text) {
                            Ok(RealtimeWsRequest::Ping) => {
                                let event = RealtimeWsEvent::Pong;
                                if let Ok(value) = serde_json::to_value(&event) {
                                    if let Some(text) = to_ws_text(value, &mut seq) {
                                        let _ = socket.send(Message::Text(text)).await;
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Snapshot) => {
                                if let Some(snapshot) = state.realtime_session_snapshot(&session_id).await {
                                    let event = RealtimeWsEvent::Snapshot {
                                        session_id: session_id.clone(),
                                        snapshot,
                                    };
                                    if let Ok(value) = serde_json::to_value(&event) {
                                        if let Some(text) = to_ws_text(value, &mut seq) {
                                            let _ = socket.send(Message::Text(text)).await;
                                        }
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Update { bar, is_new_bar, is_confirmed, bid, ask, chart_left_visible_bar_time, chart_right_visible_bar_time, include_snapshot }) => {
                                let input = RealtimeUpdateInput {
                                    bar,
                                    is_new_bar,
                                    is_confirmed,
                                    bid,
                                    ask,
                                    chart_left_visible_bar_time,
                                    chart_right_visible_bar_time,
                                    include_snapshot,
                                };
                                if let Ok(result) = apply_bar_update(&state, &session_id, input).await {
                                    for event in result.events {
                                        let _ = result.broadcaster.send(event);
                                    }
                                    if let Some(snapshot) = result.snapshot {
                                        let event = RealtimeWsEvent::Snapshot {
                                            session_id: session_id.clone(),
                                            snapshot: serde_json::to_value(snapshot)
                                                .unwrap_or(serde_json::Value::Null),
                                        };
                                        if let Ok(value) = serde_json::to_value(&event) {
                                            if let Some(text) = to_ws_text(value, &mut seq) {
                                                let _ = socket.send(Message::Text(text)).await;
                                            }
                                        }
                                    }
                                }
                            }
                            Ok(RealtimeWsRequest::Tick { time, price, volume, bid, ask, is_confirmed, chart_left_visible_bar_time, chart_right_visible_bar_time, include_snapshot }) => {
                                let input = RealtimeTickInput {
                                    time,
                                    price,
                                    volume: volume.unwrap_or(0.0),
                                    bid,
                                    ask,
                                    is_confirmed: is_confirmed.unwrap_or(false),
                                    chart_left_visible_bar_time,
                                    chart_right_visible_bar_time,
                                    include_snapshot,
                                };
                                if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                                    for event in result.events {
                                        let _ = result.broadcaster.send(event);
                                    }
                                    if let Some(snapshot) = result.snapshot {
                                        let event = RealtimeWsEvent::Snapshot {
                                            session_id: session_id.clone(),
                                            snapshot: serde_json::to_value(snapshot)
                                                .unwrap_or(serde_json::Value::Null),
                                        };
                                        if let Ok(value) = serde_json::to_value(&event) {
                                            if let Some(text) = to_ws_text(value, &mut seq) {
                                                let _ = socket.send(Message::Text(text)).await;
                                            }
                                        }
                                    }
                                }
                            }
                            Err(err) => {
                                let event = RealtimeWsEvent::Error { message: format!("Invalid request: {err}") };
                                if let Ok(value) = serde_json::to_value(&event) {
                                    if let Some(text) = to_ws_text(value, &mut seq) {
                                        let _ = socket.send(Message::Text(text)).await;
                                    }
                                }
                            }
                        }
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
            }
            recv = rx.recv() => {
                match recv {
                    Ok(value) => {
                        if let Some(text) = to_ws_text(value, &mut seq) {
                            let _ = socket.send(Message::Text(text)).await;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        continue;
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }
}
