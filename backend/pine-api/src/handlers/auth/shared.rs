use super::*;

pub(super) fn refresh_cache_key(token_hash: &str) -> String {
    format!("auth:refresh:{}", token_hash)
}

pub(super) fn refresh_cache_ttl(state: &AppState) -> u64 {
    state.auth().refresh_ttl().num_seconds().max(1) as u64
}

pub(super) fn oauth_state_key(provider: &str, state: &str) -> String {
    format!("oauth:{}:{}", provider, state)
}

pub(super) fn random_urlsafe(len: usize) -> String {
    let mut bytes = vec![0u8; len];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub(super) fn oauth_not_configured() -> (StatusCode, Json<ErrorResponse>) {
    error_response_with_code(
        StatusCode::SERVICE_UNAVAILABLE,
        ErrorCode::ApiInvalidRequest,
        "OAuth not configured".to_string(),
        ErrorMetadata::default(),
    )
}
