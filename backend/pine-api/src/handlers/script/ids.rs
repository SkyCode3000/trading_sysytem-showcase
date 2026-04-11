use super::*;

pub(super) fn invalid_script_id(value: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::BAD_REQUEST,
        ErrorCode::ApiInvalidRequest,
        format!("Invalid script id {value}"),
        ErrorMetadata::default(),
    )
}

pub(super) fn parse_script_id(value: &str) -> Result<Uuid, (StatusCode, Json<ErrorResponse>)> {
    Uuid::parse_str(value).map_err(|_| invalid_script_id(value))
}

pub(super) fn script_not_found(value: &str) -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::NOT_FOUND,
        ErrorCode::ApiInvalidRequest,
        format!("Script {value} not found"),
        ErrorMetadata::default(),
    )
}
