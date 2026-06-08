use super::*;
pub(super) use crate::services::auth::{refresh_cache_key, refresh_cache_ttl, AuthRequestContext};
use crate::services::query::optional_trimmed;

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

pub(crate) fn request_context(headers: &HeaderMap) -> AuthRequestContext {
    let user_agent = headers
        .get(axum::http::header::USER_AGENT)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.chars().take(512).collect::<String>());
    let ip = headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(',').next())
        .or_else(|| {
            headers
                .get("x-real-ip")
                .and_then(|value| value.to_str().ok())
        })
        .and_then(|value| optional_trimmed(Some(value)));
    let ip_hash = ip.map(hash_context_value);

    AuthRequestContext {
        user_agent,
        ip_hash,
    }
}

fn hash_context_value(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hex::encode(hasher.finalize())
}
