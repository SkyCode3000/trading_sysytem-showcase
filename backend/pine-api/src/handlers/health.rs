//! Health check endpoints

use axum::{extract::State, http::StatusCode};

use crate::state::AppState;

/// Health check - liveness probe
pub async fn health() -> &'static str {
    "OK"
}

/// Readiness check - verifies service is ready to handle requests
pub async fn ready(State(state): State<AppState>) -> Result<&'static str, StatusCode> {
    if state.is_ready().await {
        Ok("READY")
    } else {
        Err(StatusCode::SERVICE_UNAVAILABLE)
    }
}
