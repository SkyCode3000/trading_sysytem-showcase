//! API error types and mapping.

use axum::http::StatusCode;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::data::DataError;

/// Standard API error payload.
#[derive(Debug, Clone)]
pub struct ApiError {
    pub status: StatusCode,
    pub code: ErrorCode,
    pub message: String,
    pub metadata: ErrorMetadata,
}

impl ApiError {
    pub fn new(
        status: StatusCode,
        code: ErrorCode,
        message: impl Into<String>,
        metadata: ErrorMetadata,
    ) -> Self {
        Self {
            status,
            code,
            message: message.into(),
            metadata,
        }
    }

    pub fn invalid_request(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            ErrorCode::ApiInvalidRequest,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            ErrorCode::ApiInvalidRequest,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::CONFLICT,
            ErrorCode::ApiInvalidRequest,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            ErrorCode::ApiInvalidRequest,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn execution_error(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::ApiExecution,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn canceled(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::CONFLICT,
            ErrorCode::ApiCanceled,
            message,
            ErrorMetadata::default(),
        )
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorCode::ApiInternal,
            message,
            ErrorMetadata::default(),
        )
    }
}

impl From<pine_compiler::CompileError> for ApiError {
    fn from(err: pine_compiler::CompileError) -> Self {
        ApiError::new(
            StatusCode::BAD_REQUEST,
            err.code(),
            err.to_string(),
            err.metadata(),
        )
    }
}

impl From<pine_runtime::RuntimeError> for ApiError {
    fn from(err: pine_runtime::RuntimeError) -> Self {
        ApiError::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            err.code(),
            err.to_string(),
            err.metadata(),
        )
    }
}

impl From<DataError> for ApiError {
    fn from(err: DataError) -> Self {
        let (status, code) = match err {
            DataError::InvalidRequest(_)
            | DataError::SymbolNotFound(_)
            | DataError::InvalidTimeframe(_) => {
                (StatusCode::BAD_REQUEST, ErrorCode::ApiInvalidRequest)
            }
            DataError::NotConfigured(_) => (StatusCode::BAD_REQUEST, ErrorCode::ApiInvalidRequest),
            DataError::FetchError(_) | DataError::ApiError { .. } => {
                (StatusCode::BAD_GATEWAY, ErrorCode::ApiDataProvider)
            }
            DataError::ParseError(_) => (StatusCode::BAD_GATEWAY, ErrorCode::ApiDataProvider),
        };
        ApiError::new(status, code, err.to_string(), ErrorMetadata::default())
    }
}
