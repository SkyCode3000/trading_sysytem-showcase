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
mod routing;
mod support;
use routing::{execute_tool, handle_subscribe, handle_unsubscribe};
use support::*;
mod ai_chat;
mod send;
mod socket;
use send::send_ws_value;
use socket::ws_gateway_socket;

pub async fn ws_gateway(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(query): Query<WsGatewayQuery>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| ws_gateway_socket(socket, state, query.token))
}
