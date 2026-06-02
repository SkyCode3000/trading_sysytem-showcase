use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

use crate::authorization::permissions;
use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::state::AppState;

pub async fn permission_gate_middleware(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let method = request.method().as_str().to_string();
    let path = request.uri().path().to_string();
    let Some(required_permission) = required_permission(&method, &path) else {
        return next.run(request).await;
    };

    let Some(token) = extract_bearer(&request) else {
        return auth_response(StatusCode::UNAUTHORIZED, "Missing authorization token");
    };
    let claims = match state.auth().verify_access_token(token) {
        Ok(claims) => claims,
        Err(_) => return auth_response(StatusCode::UNAUTHORIZED, "Invalid authorization token"),
    };
    let user = match state.user_repo().get_by_id(claims.sub).await {
        Ok(Some(user)) if user.status == "active" || user.status == "system" => user,
        Ok(_) => return auth_response(StatusCode::FORBIDDEN, "User account is not active"),
        Err(_) => {
            return auth_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Authorization check failed",
            )
        }
    };
    let snapshot = match state.authorization_repo().snapshot_for_user(user.id).await {
        Ok(snapshot) => snapshot,
        Err(_) => {
            return auth_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Authorization check failed",
            )
        }
    };
    if snapshot.has_permission(required_permission) {
        return next.run(request).await;
    }

    record_denied_action(&state, user.id, &method, &path, required_permission).await;
    auth_response(
        StatusCode::FORBIDDEN,
        format!("Missing permission '{}'", required_permission),
    )
}

fn required_permission(method: &str, path: &str) -> Option<&'static str> {
    if public_path(path) {
        return None;
    }
    if path.starts_with("/v1/admin/audit/") {
        return Some(permissions::USERS_AUDIT);
    }
    if path.starts_with("/v1/admin/ai/") {
        return Some(permissions::AI_MANAGE);
    }
    if path.starts_with("/v1/admin/telegram/") {
        return if is_read(method) {
            Some(permissions::TELEGRAM_READ)
        } else {
            Some(permissions::TELEGRAM_MANAGE)
        };
    }
    if path.starts_with("/v1/admin/database") {
        return if is_read(method) {
            Some(permissions::SYSTEM_READ)
        } else {
            Some(permissions::SYSTEM_MAINTAIN)
        };
    }
    if path.starts_with("/v1/admin/resources") {
        return Some(permissions::SYSTEM_READ);
    }
    if path.starts_with("/v1/admin/observability") {
        return Some(permissions::SYSTEM_READ);
    }
    if path.starts_with("/v1/admin/settings") {
        return if is_read(method) {
            Some(permissions::SYSTEM_READ)
        } else {
            Some(permissions::SYSTEM_MAINTAIN)
        };
    }
    if path.starts_with("/v1/admin/invites") {
        return if is_read(method) {
            Some(permissions::USERS_READ)
        } else {
            Some(permissions::USERS_MANAGE)
        };
    }
    if path.starts_with("/v1/admin/users") {
        if path.contains("/login-history") {
            return Some(permissions::USERS_AUDIT);
        }
        if path.contains("/sessions")
            || path.ends_with("/password-reset")
            || path.ends_with("/email-verification")
        {
            return Some(permissions::USERS_MANAGE);
        }
        if method.eq_ignore_ascii_case("POST") || method.eq_ignore_ascii_case("DELETE") {
            return Some(permissions::USERS_MANAGE);
        }
        if path.ends_with("/roles") {
            return Some(permissions::USERS_MANAGE_ROLES);
        }
        if path.ends_with("/status") {
            return Some(permissions::USERS_MANAGE);
        }
        if method.eq_ignore_ascii_case("PATCH") || method.eq_ignore_ascii_case("PUT") {
            return Some(permissions::USERS_MANAGE);
        }
        return Some(permissions::USERS_READ);
    }
    if path.starts_with("/v1/admin/roles") {
        return if is_read(method) {
            Some(permissions::USERS_READ)
        } else {
            Some(permissions::USERS_MANAGE_ROLES)
        };
    }
    if path.starts_with("/v1/admin/permissions") {
        return Some(permissions::USERS_READ);
    }
    if path.starts_with("/v1/profile") {
        return if is_read(method) {
            Some(permissions::PROFILE_READ)
        } else {
            Some(permissions::PROFILE_UPDATE)
        };
    }
    if path.starts_with("/v1/notifications") {
        return if is_read(method) {
            Some(permissions::NOTIFICATIONS_READ)
        } else {
            Some(permissions::NOTIFICATIONS_MANAGE)
        };
    }
    if path.starts_with("/v1/delivery/events") {
        return if path.ends_with("/retry") || path.ends_with("/cancel-retry") {
            Some(permissions::DELIVERY_MANAGE)
        } else {
            Some(permissions::DELIVERY_READ)
        };
    }
    if path.starts_with("/v1/delivery/") {
        return if is_read(method) {
            Some(permissions::DELIVERY_READ)
        } else {
            Some(permissions::DELIVERY_MANAGE)
        };
    }
    if path.starts_with("/v1/telegram/control/webhook") {
        return None;
    }
    if path.starts_with("/v1/telegram/control/inbound")
        || path.starts_with("/v1/telegram/control/ai")
    {
        return if is_read(method) {
            Some(permissions::TELEGRAM_READ)
        } else {
            Some(permissions::TELEGRAM_CONTROL)
        };
    }
    if path.starts_with("/v1/telegram/signals/send")
        || path.starts_with("/v1/telegram/message-templates/test-send")
    {
        return Some(permissions::DELIVERY_SEND);
    }
    if path.starts_with("/v1/telegram/") {
        return if is_read(method) {
            Some(permissions::TELEGRAM_READ)
        } else {
            Some(permissions::TELEGRAM_MANAGE)
        };
    }
    if path.starts_with("/v1/ops/capabilities") {
        return Some(permissions::OPS_READ);
    }
    if path.starts_with("/v1/ops/execute") {
        return Some(permissions::OPS_EXECUTE);
    }
    if path.starts_with("/v1/control/") {
        return if is_read(method) || path.ends_with("/status") || path.ends_with("/status/batch") {
            Some(permissions::STRATEGY_READ)
        } else if path.contains("/certification") {
            Some(permissions::STRATEGY_CERTIFY)
        } else {
            Some(permissions::STRATEGY_CONTROL)
        };
    }
    if path.starts_with("/v1/compile") || path.starts_with("/v1/extract-inputs") {
        return Some(permissions::STRATEGY_COMPILE);
    }
    if path.starts_with("/v1/backtest") || path.starts_with("/v1/engine/compat") {
        return Some(permissions::STRATEGY_COMPILE);
    }
    if path.starts_with("/v1/realtime/") || path == "/v1/ws" {
        return if is_read(method) {
            Some(permissions::STRATEGY_READ)
        } else {
            Some(permissions::STRATEGY_COMPILE)
        };
    }
    if path.starts_with("/v1/symbols")
        || path.starts_with("/v1/timeframes")
        || path.starts_with("/v1/data/")
        || path.starts_with("/v1/market/ticks")
        || path.starts_with("/v1/render/chart")
    {
        return if is_read(method) {
            Some(permissions::MARKET_DATA_READ)
        } else {
            Some(permissions::MARKET_DATA_WRITE)
        };
    }
    if path.starts_with("/v1/paper/accounts")
        || path.starts_with("/v1/paper/funding")
        || path.starts_with("/v1/paper/symbol")
    {
        return if is_read(method) {
            Some(permissions::PAPER_TRADE_READ)
        } else {
            Some(permissions::PAPER_TRADE_MANAGE)
        };
    }
    if path.starts_with("/v1/paper/orders")
        || path.starts_with("/v1/paper/market/")
        || path.starts_with("/v1/paper/fills")
        || path.starts_with("/v1/paper/positions")
        || path.starts_with("/v1/paper/snapshot")
        || path.starts_with("/v1/paper/metrics")
    {
        return if is_read(method) {
            Some(permissions::PAPER_TRADE_READ)
        } else {
            Some(permissions::PAPER_TRADE_TRADE)
        };
    }
    if path.starts_with("/v1/bots") {
        if path.contains("/start")
            || path.contains("/stop")
            || path.contains("/orders")
            || path.contains("/positions/close")
        {
            return if is_read(method) {
                Some(permissions::BOT_READ)
            } else {
                Some(permissions::BOT_CONTROL)
            };
        }
        return if is_read(method) {
            Some(permissions::BOT_READ)
        } else {
            Some(permissions::BOT_WRITE)
        };
    }
    if path.starts_with("/v1/scripts") {
        if path.ends_with("/compile") || path.contains("/artifacts/") {
            return Some(permissions::STRATEGY_COMPILE);
        }
        if path.ends_with("/import") {
            return Some(permissions::STRATEGY_IMPORT);
        }
        if method.eq_ignore_ascii_case("DELETE") {
            return Some(permissions::STRATEGY_DELETE);
        }
        return if is_read(method) {
            Some(permissions::STRATEGY_READ)
        } else {
            Some(permissions::STRATEGY_WRITE)
        };
    }
    if path.starts_with("/v1/tradingview/collector-service")
        || path.starts_with("/v1/tradingview/collector/")
        || path.starts_with("/v1/tradingview/run/")
    {
        return if is_read(method) || path.ends_with("/status") || path.contains("/artifacts/") {
            Some(permissions::SYSTEM_READ)
        } else {
            Some(permissions::SYSTEM_MAINTAIN)
        };
    }
    if path.starts_with("/v1/tradingview/") {
        return if is_read(method) || path.contains("/comments") || path.contains("/artifacts/") {
            Some(permissions::STRATEGY_READ)
        } else {
            Some(permissions::STRATEGY_IMPORT)
        };
    }
    if path.starts_with("/v1/optimizer/health/policies") {
        return if is_read(method) {
            Some(permissions::OPTIMIZER_READ)
        } else {
            Some(permissions::OPTIMIZER_MANAGE)
        };
    }
    if path.starts_with("/v1/optimizer/presets") || path.starts_with("/v1/optimizer/schedules") {
        if path.ends_with("/run") {
            return Some(permissions::OPTIMIZER_RUN);
        }
        return if is_read(method) {
            Some(permissions::OPTIMIZER_READ)
        } else {
            Some(permissions::OPTIMIZER_MANAGE)
        };
    }
    if path.starts_with("/v1/optimizer/run")
        || path.ends_with("/repeat")
        || path.ends_with("/cancel")
    {
        return Some(permissions::OPTIMIZER_RUN);
    }
    if path.starts_with("/v1/optimizer/") {
        return if is_read(method) {
            Some(permissions::OPTIMIZER_READ)
        } else {
            Some(permissions::OPTIMIZER_MANAGE)
        };
    }
    if path.starts_with("/v1/ai/settings") {
        return if is_read(method) {
            Some(permissions::AI_USE)
        } else {
            Some(permissions::AI_MANAGE)
        };
    }
    if path.starts_with("/v1/ai/") {
        return Some(permissions::AI_USE);
    }
    if path.starts_with("/v1/speech/") || path.starts_with("/v1/sandbox/") {
        return Some(permissions::SANDBOX_USE);
    }

    None
}

fn public_path(path: &str) -> bool {
    path == "/health"
        || path == "/ready"
        || path == "/metrics"
        || path.starts_with("/v1/auth/")
        || path.starts_with("/v1/events/stream")
        || path.starts_with("/v1/realtime/stream")
        || path.starts_with("/v1/admin/terminal/ws")
        || path == "/v1/tradingview/preview"
        || path == "/v1/ws"
}

fn is_read(method: &str) -> bool {
    method.eq_ignore_ascii_case("GET") || method.eq_ignore_ascii_case("HEAD")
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

async fn record_denied_action(
    state: &AppState,
    user_id: uuid::Uuid,
    method: &str,
    path: &str,
    permission: &str,
) {
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(user_id),
            action: "authorization.denied",
            category: "authorization",
            risk_level: "high",
            method: Some(method),
            path: Some(path),
            status_code: Some(i32::from(StatusCode::FORBIDDEN.as_u16())),
            success: false,
            source: "api",
            target_kind: Some("permission"),
            target_id: Some(permission),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata: json!({ "required_permission": permission }),
        })
        .await;
}

fn auth_response(status: StatusCode, message: impl Into<String>) -> Response {
    let message = message.into();
    (
        status,
        Json(json!({
            "error": if status == StatusCode::UNAUTHORIZED {
                "UNAUTHORIZED"
            } else if status == StatusCode::FORBIDDEN {
                "FORBIDDEN"
            } else {
                "AUTHORIZATION_ERROR"
            },
            "message": message,
        })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn admin_user_mutations_require_user_management_permissions() {
        assert_eq!(
            required_permission("POST", "/v1/admin/users"),
            Some(permissions::USERS_MANAGE)
        );
        assert_eq!(
            required_permission(
                "PATCH",
                "/v1/admin/users/0190e9b4-c7d2-7fb2-bba8-21e32760f851"
            ),
            Some(permissions::USERS_MANAGE)
        );
        assert_eq!(
            required_permission(
                "DELETE",
                "/v1/admin/users/0190e9b4-c7d2-7fb2-bba8-21e32760f851"
            ),
            Some(permissions::USERS_MANAGE)
        );
        assert_eq!(
            required_permission(
                "PUT",
                "/v1/admin/users/0190e9b4-c7d2-7fb2-bba8-21e32760f851/roles"
            ),
            Some(permissions::USERS_MANAGE_ROLES)
        );
    }

    #[test]
    fn role_mutations_are_separated_from_role_reads() {
        assert_eq!(
            required_permission("GET", "/v1/admin/roles"),
            Some(permissions::USERS_READ)
        );
        assert_eq!(
            required_permission("POST", "/v1/admin/roles"),
            Some(permissions::USERS_MANAGE_ROLES)
        );
        assert_eq!(
            required_permission("PATCH", "/v1/admin/roles/custom_research"),
            Some(permissions::USERS_MANAGE_ROLES)
        );
        assert_eq!(
            required_permission("DELETE", "/v1/admin/roles/custom_research"),
            Some(permissions::USERS_MANAGE_ROLES)
        );
    }

    #[test]
    fn audit_routes_require_audit_permission() {
        assert_eq!(
            required_permission("GET", "/v1/admin/audit/events"),
            Some(permissions::USERS_AUDIT)
        );
        assert_eq!(
            required_permission("GET", "/v1/admin/audit/analytics"),
            Some(permissions::USERS_AUDIT)
        );
    }

    #[test]
    fn admin_resource_routes_require_system_read_permission() {
        assert_eq!(
            required_permission("GET", "/v1/admin/resources"),
            Some(permissions::SYSTEM_READ)
        );
        assert_eq!(
            required_permission("GET", "/v1/admin/observability/logs"),
            Some(permissions::SYSTEM_READ)
        );
        assert_eq!(
            required_permission("GET", "/v1/admin/observability/sql"),
            Some(permissions::SYSTEM_READ)
        );
    }

    #[test]
    fn admin_integration_routes_require_integration_permissions() {
        assert_eq!(
            required_permission("GET", "/v1/admin/ai/settings"),
            Some(permissions::AI_MANAGE)
        );
        assert_eq!(
            required_permission("PUT", "/v1/admin/ai/settings"),
            Some(permissions::AI_MANAGE)
        );
        assert_eq!(
            required_permission("GET", "/v1/admin/telegram/settings"),
            Some(permissions::TELEGRAM_READ)
        );
        assert_eq!(
            required_permission("PUT", "/v1/admin/telegram/settings"),
            Some(permissions::TELEGRAM_MANAGE)
        );
    }

    #[test]
    fn admin_database_routes_split_read_and_mutation_permissions() {
        assert_eq!(
            required_permission("GET", "/v1/admin/database/tables"),
            Some(permissions::SYSTEM_READ)
        );
        assert_eq!(
            required_permission("PATCH", "/v1/admin/database/tables/public/users/rows"),
            Some(permissions::SYSTEM_MAINTAIN)
        );
        assert_eq!(
            required_permission("DELETE", "/v1/admin/database/tables/public/users/rows"),
            Some(permissions::SYSTEM_MAINTAIN)
        );
    }

    #[test]
    fn admin_terminal_socket_auth_is_handled_by_upgrade_handler() {
        assert_eq!(required_permission("GET", "/v1/admin/terminal/ws"), None);
    }

    #[test]
    fn tradingview_preview_is_public_for_image_tags() {
        assert_eq!(required_permission("GET", "/v1/tradingview/preview"), None);
    }

    #[test]
    fn account_security_admin_routes_require_specific_permissions() {
        assert_eq!(
            required_permission("GET", "/v1/admin/invites"),
            Some(permissions::USERS_READ)
        );
        assert_eq!(
            required_permission("POST", "/v1/admin/invites"),
            Some(permissions::USERS_MANAGE)
        );
        assert_eq!(
            required_permission(
                "GET",
                "/v1/admin/users/0190e9b4-c7d2-7fb2-bba8-21e32760f851/sessions"
            ),
            Some(permissions::USERS_MANAGE)
        );
        assert_eq!(
            required_permission(
                "GET",
                "/v1/admin/users/0190e9b4-c7d2-7fb2-bba8-21e32760f851/login-history"
            ),
            Some(permissions::USERS_AUDIT)
        );
        assert_eq!(
            required_permission(
                "POST",
                "/v1/admin/users/0190e9b4-c7d2-7fb2-bba8-21e32760f851/password-reset"
            ),
            Some(permissions::USERS_MANAGE)
        );
    }
}
