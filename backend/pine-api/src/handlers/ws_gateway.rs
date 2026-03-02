//! WebSocket gateway (multiplex realtime + app events)

use std::collections::{hash_map::DefaultHasher, HashMap};
use std::hash::{Hash, Hasher};
use std::time::Instant;

use crate::handlers::ws::build_ws_envelope;
use crate::state::AppState;
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    response::IntoResponse,
};
use metrics::{counter, histogram};
use serde::Deserialize;
use tokio::sync::{broadcast, mpsc, oneshot};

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
    Ping,
}

struct SubscriptionHandle {
    shutdown: oneshot::Sender<()>,
    _task: tokio::task::JoinHandle<()>,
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
                                    &mut socket,
                                    &mut seq,
                                )
                                .await;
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
        let _ = handle.shutdown.send(());
    }
    if let Some(handle) = app_events_sub {
        let _ = handle.shutdown.send(());
    }
    counter!("ws_gateway_connections_total", "state" => "closed").increment(1);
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
                let _ = handle.shutdown.send(());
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
                let _ = handle.shutdown.send(());
            }
        }
        "app_events" => {
            if let Some(handle) = app_events_sub.take() {
                let _ = handle.shutdown.send(());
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
