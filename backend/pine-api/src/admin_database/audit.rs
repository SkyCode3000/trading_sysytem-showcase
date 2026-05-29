use axum::http::StatusCode;
use serde_json::{json, Value};

use crate::repositories::user_action_log_repo::UserActionLogParams;
use crate::state::AppState;

use super::models::AdminDatabaseTableSummary;

pub(super) async fn record_database_action(
    state: &AppState,
    user_id: uuid::Uuid,
    action: &'static str,
    table: &AdminDatabaseTableSummary,
    metadata: Option<Value>,
) {
    let target_id = format!("{}.{}", table.schema, table.table);
    let _ = state
        .user_action_log_repo()
        .record(UserActionLogParams {
            user_id: Some(user_id),
            action,
            category: "database",
            risk_level: "high",
            method: None,
            path: Some("/v1/admin/database"),
            status_code: Some(i32::from(StatusCode::OK.as_u16())),
            success: true,
            source: "api",
            target_kind: Some("database_table"),
            target_id: Some(&target_id),
            request_id: None,
            ip_hash: None,
            user_agent: None,
            duration_ms: None,
            metadata: metadata.unwrap_or_else(|| json!({})),
        })
        .await;
}
