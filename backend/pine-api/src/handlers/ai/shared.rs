use super::*;

pub(super) fn parse_uuid(s: &str) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(s).map_err(|_| {
        error_response_with_code(
            StatusCode::BAD_REQUEST,
            ErrorCode::ApiInvalidRequest,
            "Invalid ID".to_string(),
            ErrorMetadata::default(),
        )
    })
}

pub(super) fn not_found(msg: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        msg.to_string(),
        ErrorMetadata::default(),
    )
}
