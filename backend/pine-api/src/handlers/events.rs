//! App event streaming (WebSocket)

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::StatusCode,
    response::IntoResponse,
};
use serde::Deserialize;
use uuid::Uuid;

use crate::handlers::ws::build_ws_envelope;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct EventsQuery {
    pub token: String,
}

pub async fn events_stream(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(query): Query<EventsQuery>,
) -> impl IntoResponse {
    let claims = match state.auth().verify_access_token(&query.token) {
        Ok(claims) => claims,
        Err(_) => return StatusCode::UNAUTHORIZED.into_response(),
    };
    let user_id = claims.sub;
    ws.on_upgrade(move |socket| events_socket(socket, state, user_id))
}

async fn events_socket(mut socket: WebSocket, state: AppState, user_id: Uuid) {
    let mut rx = state.events().subscribe();
    let mut seq: u64 = 0;

    loop {
        tokio::select! {
            msg = socket.recv() => {
                match msg {
                    Some(Ok(Message::Ping(payload))) => {
                        let _ = socket.send(Message::Pong(payload)).await;
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(_)) => break,
                    _ => {}
                }
            }
            event = rx.recv() => {
                match event {
                    Ok(event) => {
                        if event.user_id != user_id {
                            continue;
                        }
                        if let Ok(payload) = serde_json::to_value(&event.payload) {
                            let payload = build_ws_envelope(payload, &mut seq);
                            if let Ok(text) = serde_json::to_string(&payload) {
                                if socket.send(Message::Text(text)).await.is_err() {
                                    break;
                                }
                            }
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(_) => break,
                }
            }
        }
    }
}
