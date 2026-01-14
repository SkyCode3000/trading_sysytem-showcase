//! Common types and utilities for handlers

use axum::{http::StatusCode, Json};
use serde::Serialize;
use std::io::Write;

use pine_ir::{ErrorCode, ErrorMetadata, Span};

use crate::error::ApiError;

/// Standard error response
#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub span: Option<Span>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub trace: Vec<String>,
}

/// Type alias for handler error responses
pub type HandlerError = (StatusCode, Json<ErrorResponse>);

/// Create an error response
pub fn error_response(api_error: ApiError) -> HandlerError {
    let response = ErrorResponse::from_api_error(&api_error);
    (api_error.status, Json(response))
}

pub fn error_response_with_code(
    status: StatusCode,
    code: ErrorCode,
    message: impl Into<String>,
    metadata: ErrorMetadata,
) -> HandlerError {
    error_response(ApiError::new(status, code, message, metadata))
}

impl ErrorResponse {
    pub fn from_api_error(err: &ApiError) -> Self {
        Self {
            error: err.code.as_str().to_string(),
            message: err.message.clone(),
            span: err.metadata.span,
            trace: err.metadata.trace.clone(),
        }
    }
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
