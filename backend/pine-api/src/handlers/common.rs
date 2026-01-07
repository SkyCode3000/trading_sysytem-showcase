//! Common types and utilities for handlers

use axum::{http::StatusCode, Json};
use serde::Serialize;
use std::io::Write;

/// Standard error response
#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
    pub message: String,
}

/// Type alias for handler error responses
pub type HandlerError = (StatusCode, Json<ErrorResponse>);

/// Create an error response
pub fn error_response(status: StatusCode, error: &str, message: impl Into<String>) -> HandlerError {
    (
        status,
        Json(ErrorResponse {
            error: error.to_string(),
            message: message.into(),
        }),
    )
}

/// Write debug log to file
pub fn debug_log(msg: &str) {
    use std::fs::OpenOptions;
    if let Ok(mut file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open("pine_debug.log")
    {
        let timestamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        let _ = writeln!(file, "[{}] {}", timestamp, msg);
    }
}
