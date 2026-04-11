use super::*;

pub(super) type HandlerResult<T> = Result<T, (StatusCode, Json<ErrorResponse>)>;

pub(super) fn invalid_bot_id() -> (StatusCode, Json<ErrorResponse>) {
    bad_request("Invalid bot id")
}

pub(super) fn bot_not_found() -> (StatusCode, Json<ErrorResponse>) {
    not_found("Bot not found")
}

pub(super) fn order_not_found() -> (StatusCode, Json<ErrorResponse>) {
    not_found("Order not found")
}

pub(super) fn forbidden() -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::FORBIDDEN,
        ErrorCode::ApiInvalidRequest,
        "Forbidden".to_string(),
        ErrorMetadata::default(),
    )
}

pub(super) fn bad_request(message: impl Into<String>) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::BAD_REQUEST,
        ErrorCode::ApiInvalidRequest,
        message.into(),
        ErrorMetadata::default(),
    )
}

pub(super) fn conflict(message: impl Into<String>) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::CONFLICT,
        ErrorCode::ApiInvalidRequest,
        message.into(),
        ErrorMetadata::default(),
    )
}

pub(super) fn internal(error: impl ToString) -> (StatusCode, Json<ErrorResponse>) {
    error_response(ApiError::internal(error.to_string()))
}

fn not_found(message: impl Into<String>) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        message.into(),
        ErrorMetadata::default(),
    )
}
