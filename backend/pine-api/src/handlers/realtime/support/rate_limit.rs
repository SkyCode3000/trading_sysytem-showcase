use super::*;

pub(in crate::handlers::realtime) fn handler_error_to_response(err: HandlerError) -> Response {
    err.into_response()
}

fn header_value_from_u64(value: u64) -> Option<HeaderValue> {
    HeaderValue::from_str(&value.to_string()).ok()
}

pub(in crate::handlers::realtime) fn insert_rate_limit_headers(
    headers: &mut HeaderMap,
    info: RateLimitInfo,
) {
    if let Some(value) = header_value_from_u64(info.limit as u64) {
        headers.insert(
            axum::http::HeaderName::from_static("ratelimit-limit"),
            value,
        );
    }
    if let Some(value) = header_value_from_u64(info.remaining as u64) {
        headers.insert(
            axum::http::HeaderName::from_static("ratelimit-remaining"),
            value,
        );
    }
    if let Some(value) = header_value_from_u64(info.reset_after_secs) {
        headers.insert(
            axum::http::HeaderName::from_static("ratelimit-reset"),
            value,
        );
    }
}

pub(in crate::handlers::realtime) fn touch_and_check_rate_limit(
    session: &mut RealtimeSession,
    now: Instant,
    limit: Option<u32>,
) -> Result<Option<RateLimitInfo>, Response> {
    if let Some(limit) = limit {
        let info = session.rate_limit.check(now, limit);
        if !info.allowed {
            let mut response = error_response_with_code(
                StatusCode::TOO_MANY_REQUESTS,
                ErrorCode::ApiRateLimit,
                "Realtime update rate limit exceeded.",
                ErrorMetadata::default(),
            )
            .into_response();
            let headers = response.headers_mut();
            insert_rate_limit_headers(headers, info);
            if let Some(value) = header_value_from_u64(info.reset_after_secs) {
                headers.insert(header::RETRY_AFTER, value);
            }
            return Err(response);
        }
        session.last_activity = now;
        return Ok(Some(info));
    }
    session.last_activity = now;
    Ok(None)
}
