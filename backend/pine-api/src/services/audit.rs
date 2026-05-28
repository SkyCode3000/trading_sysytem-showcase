use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::user_action_log_repo::{UserActionEventRecord, UserActionSummaryRecord};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct UserActionEventsQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub user_id: Option<Uuid>,
    pub category: Option<String>,
    pub action: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UserActionSummaryQuery {
    pub days: Option<i64>,
    pub user_id: Option<Uuid>,
}

#[derive(Debug, Serialize)]
pub struct UserActionEventsResponse {
    pub events: Vec<UserActionEventResponse>,
}

#[derive(Debug, Serialize)]
pub struct UserActionSummaryResponse {
    pub since: DateTime<Utc>,
    pub actions: Vec<UserActionSummaryItem>,
}

#[derive(Debug, Serialize)]
pub struct UserActionEventResponse {
    pub id: String,
    pub user_id: Option<String>,
    pub action: String,
    pub category: String,
    pub risk_level: String,
    pub method: Option<String>,
    pub path: Option<String>,
    pub status_code: Option<i32>,
    pub success: bool,
    pub source: String,
    pub target_kind: Option<String>,
    pub target_id: Option<String>,
    pub request_id: Option<String>,
    pub ip_hash: Option<String>,
    pub user_agent: Option<String>,
    pub duration_ms: Option<i32>,
    pub metadata: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct UserActionSummaryItem {
    pub action: String,
    pub category: String,
    pub risk_level: String,
    pub total: i64,
    pub succeeded: i64,
    pub failed: i64,
    pub latest_at: DateTime<Utc>,
}

pub async fn list_user_action_events(
    state: &AppState,
    query: UserActionEventsQuery,
) -> Result<UserActionEventsResponse, ApiError> {
    let limit = query.limit.unwrap_or(100).clamp(1, 500);
    let offset = query.offset.unwrap_or(0).max(0);
    let category = query
        .category
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let action = query
        .action
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let events = state
        .user_action_log_repo()
        .list(limit, offset, query.user_id, category, action)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(event_response)
        .collect();
    Ok(UserActionEventsResponse { events })
}

pub async fn user_action_summary(
    state: &AppState,
    query: UserActionSummaryQuery,
) -> Result<UserActionSummaryResponse, ApiError> {
    let days = query.days.unwrap_or(7).clamp(1, 365);
    let since = Utc::now() - Duration::days(days);
    let actions = state
        .user_action_log_repo()
        .summary(since, query.user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .into_iter()
        .map(summary_item)
        .collect();
    Ok(UserActionSummaryResponse { since, actions })
}

fn event_response(record: UserActionEventRecord) -> UserActionEventResponse {
    UserActionEventResponse {
        id: record.id.to_string(),
        user_id: record.user_id.map(|id| id.to_string()),
        action: record.action,
        category: record.category,
        risk_level: record.risk_level,
        method: record.method,
        path: record.path,
        status_code: record.status_code,
        success: record.success,
        source: record.source,
        target_kind: record.target_kind,
        target_id: record.target_id,
        request_id: record.request_id,
        ip_hash: record.ip_hash,
        user_agent: record.user_agent,
        duration_ms: record.duration_ms,
        metadata: record.metadata,
        created_at: record.created_at,
    }
}

fn summary_item(record: UserActionSummaryRecord) -> UserActionSummaryItem {
    UserActionSummaryItem {
        action: record.action,
        category: record.category,
        risk_level: record.risk_level,
        total: record.total,
        succeeded: record.succeeded,
        failed: record.failed,
        latest_at: record.latest_at,
    }
}
