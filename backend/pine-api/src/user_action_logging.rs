use std::time::Instant;

use axum::extract::{Request, State};
use axum::middleware::Next;
use axum::response::Response;
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::state::AppState;

pub async fn user_action_middleware(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let started_at = Instant::now();
    let method = request.method().as_str().to_string();
    let path = request.uri().path().to_string();
    let user_id = request_user_id(&state, &request);
    let user_agent = header_value(&request, axum::http::header::USER_AGENT).map(truncate_header);
    let request_id = header_value(&request, "x-request-id").map(truncate_header);
    let ip_hash = request_ip_hash(&request);
    let action = classify_request_action(&method, &path);

    let response = next.run(request).await;

    let Some(action) = action else {
        return response;
    };
    let status_code = i32::from(response.status().as_u16());
    let success = response.status().is_success();
    let duration_ms = started_at.elapsed().as_millis().min(i32::MAX as u128) as i32;
    let category = classify_category(&path);
    let risk_level = classify_risk(&method, &path);
    let source = classify_source(&path);
    let state_for_log = state.clone();

    tokio::spawn(async move {
        let _ = state_for_log
            .user_action_log_repo()
            .record(UserActionLogParams {
                user_id,
                action: &action,
                category: &category,
                risk_level: &risk_level,
                method: Some(&method),
                path: Some(&path),
                status_code: Some(status_code),
                success,
                source: &source,
                target_kind: None,
                target_id: None,
                request_id: request_id.as_deref(),
                ip_hash: ip_hash.as_deref(),
                user_agent: user_agent.as_deref(),
                duration_ms: Some(duration_ms),
                metadata: json!({
                    "status_class": status_code / 100,
                }),
            })
            .await;
    });

    response
}

fn request_user_id(state: &AppState, request: &Request) -> Option<Uuid> {
    let token = extract_bearer(request)?;
    state
        .auth()
        .verify_access_token(token)
        .ok()
        .map(|claims| claims.sub)
}

fn classify_request_action(method: &str, path: &str) -> Option<String> {
    if !path.starts_with("/v1/") || should_skip_path(path) {
        return None;
    }
    if method.eq_ignore_ascii_case("GET") || method.eq_ignore_ascii_case("HEAD") {
        return None;
    }
    let normalized = path
        .trim_start_matches("/v1/")
        .split('/')
        .filter(|segment| !segment.is_empty())
        .take(4)
        .map(normalize_segment)
        .collect::<Vec<_>>()
        .join(".");
    if normalized.is_empty() {
        return None;
    }
    Some(format!(
        "api.{}.{}",
        method.to_ascii_lowercase(),
        normalized
    ))
}

fn classify_category(path: &str) -> String {
    let category = path
        .trim_start_matches("/v1/")
        .split('/')
        .next()
        .filter(|value| !value.is_empty())
        .unwrap_or("api");
    match category {
        "paper" => "paper_trade",
        "tradingview" => "tradingview",
        "auth" => "auth",
        "admin" if path.starts_with("/v1/admin/database") => "database",
        "admin" => "users",
        other => other,
    }
    .to_string()
}

fn classify_risk(method: &str, path: &str) -> String {
    if path.starts_with("/v1/admin/database") && !method.eq_ignore_ascii_case("GET") {
        return "high".to_string();
    }
    if method.eq_ignore_ascii_case("DELETE")
        || path.contains("/start")
        || path.contains("/stop")
        || path.contains("/orders")
        || path.contains("/execute")
        || path.contains("/control/")
        || path.contains("/roles")
        || path.contains("/status")
    {
        return "high".to_string();
    }
    if method.eq_ignore_ascii_case("PATCH")
        || method.eq_ignore_ascii_case("PUT")
        || path.contains("/run")
        || path.contains("/replay")
        || path.contains("/send")
        || path.contains("/import")
    {
        return "medium".to_string();
    }
    "low".to_string()
}

fn classify_source(path: &str) -> String {
    if path.contains("/telegram/control/webhook") {
        "webhook".to_string()
    } else {
        "api".to_string()
    }
}

fn normalize_segment(segment: &str) -> String {
    if segment.len() >= 32
        && segment
            .chars()
            .all(|ch| ch.is_ascii_hexdigit() || ch == '-')
    {
        return "id".to_string();
    }
    segment.replace('-', "_")
}

fn should_skip_path(path: &str) -> bool {
    path.starts_with("/v1/auth/")
        || path.starts_with("/v1/events/stream")
        || path.starts_with("/v1/realtime/stream")
        || path == "/v1/ws"
}

fn request_ip_hash(request: &Request) -> Option<String> {
    header_value(request, "x-forwarded-for")
        .or_else(|| header_value(request, "x-real-ip"))
        .map(|value| {
            let first = value.split(',').next().unwrap_or(value).trim();
            let mut hasher = Sha256::new();
            hasher.update(first.as_bytes());
            hex::encode(hasher.finalize())
        })
}

fn extract_bearer(request: &Request) -> Option<&str> {
    let value = request
        .headers()
        .get(axum::http::header::AUTHORIZATION)?
        .to_str()
        .ok()?;
    value
        .strip_prefix("Bearer ")
        .or_else(|| value.strip_prefix("bearer "))
}

fn header_value<'a>(
    request: &'a Request,
    name: impl axum::http::header::AsHeaderName,
) -> Option<&'a str> {
    request.headers().get(name)?.to_str().ok()
}

fn truncate_header(value: &str) -> String {
    const MAX_HEADER_LEN: usize = 512;
    value.chars().take(MAX_HEADER_LEN).collect()
}
