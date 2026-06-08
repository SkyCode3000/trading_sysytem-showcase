use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::error::ApiError;
use crate::repositories::user_action_log_repo::{UserActionEventRecord, UserActionSummaryRecord};
use crate::services::query::{bounded_days, BoundedPagination};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct UserActionEventsQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub user_id: Option<Uuid>,
    pub category: Option<String>,
    pub action: Option<String>,
    pub risk_level: Option<String>,
    pub success: Option<bool>,
    pub days: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct UserActionSummaryQuery {
    pub days: Option<i64>,
    pub user_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
pub struct UserActionAnalyticsQuery {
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
pub struct UserActionAnalyticsResponse {
    pub since: DateTime<Utc>,
    pub total_events: i64,
    pub succeeded: i64,
    pub failed: i64,
    pub failure_rate: f64,
    pub active_users: i64,
    pub avg_duration_ms: Option<f64>,
    pub daily: Vec<UserActionDailyItem>,
    pub categories: Vec<UserActionBreakdownItem>,
    pub risk_levels: Vec<UserActionBreakdownItem>,
    pub sources: Vec<UserActionBreakdownItem>,
    pub top_users: Vec<UserActionUserItem>,
    pub top_actions: Vec<UserActionSummaryItem>,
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

#[derive(Debug, Serialize)]
pub struct UserActionDailyItem {
    pub day: String,
    pub total: i64,
    pub succeeded: i64,
    pub failed: i64,
}

#[derive(Debug, Serialize)]
pub struct UserActionBreakdownItem {
    pub key: String,
    pub total: i64,
    pub failed: i64,
}

#[derive(Debug, Serialize)]
pub struct UserActionUserItem {
    pub user_id: Option<String>,
    pub email: Option<String>,
    pub display_name: Option<String>,
    pub total: i64,
    pub failed: i64,
    pub latest_at: DateTime<Utc>,
}

pub async fn list_user_action_events(
    state: &AppState,
    query: UserActionEventsQuery,
) -> Result<UserActionEventsResponse, ApiError> {
    let pagination = BoundedPagination::from_query(query.limit, query.offset, 100, 500);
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
    let risk_level = query
        .risk_level
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let since = query
        .days
        .map(|days| Utc::now() - Duration::days(bounded_days(Some(days), 7, 365)));
    let events = state
        .user_action_log_repo()
        .list(
            pagination.limit,
            pagination.offset,
            query.user_id,
            category,
            action,
            risk_level,
            query.success,
            since,
        )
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
    let days = bounded_days(query.days, 7, 365);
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

pub async fn user_action_analytics(
    state: &AppState,
    query: UserActionAnalyticsQuery,
) -> Result<UserActionAnalyticsResponse, ApiError> {
    let days = bounded_days(query.days, 14, 365);
    let since = Utc::now() - Duration::days(days);
    let repo = state.user_action_log_repo();
    let totals = repo
        .totals(since, query.user_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let (daily, categories, risk_levels, sources, top_users, top_actions) = tokio::try_join!(
        repo.daily_activity(since, query.user_id),
        repo.category_breakdown(since, query.user_id),
        repo.risk_breakdown(since, query.user_id),
        repo.source_breakdown(since, query.user_id),
        repo.top_users(since, query.user_id),
        repo.summary(since, query.user_id),
    )
    .map_err(|error| ApiError::internal(error.to_string()))?;

    let failure_rate = if totals.total > 0 {
        totals.failed as f64 / totals.total as f64
    } else {
        0.0
    };

    Ok(UserActionAnalyticsResponse {
        since,
        total_events: totals.total,
        succeeded: totals.succeeded,
        failed: totals.failed,
        failure_rate,
        active_users: totals.active_users,
        avg_duration_ms: totals.avg_duration_ms,
        daily: daily
            .into_iter()
            .map(|item| UserActionDailyItem {
                day: item.day.to_string(),
                total: item.total,
                succeeded: item.succeeded,
                failed: item.failed,
            })
            .collect(),
        categories: categories.into_iter().map(breakdown_item).collect(),
        risk_levels: risk_levels.into_iter().map(breakdown_item).collect(),
        sources: sources.into_iter().map(breakdown_item).collect(),
        top_users: top_users
            .into_iter()
            .map(|item| UserActionUserItem {
                user_id: item.user_id.map(|id| id.to_string()),
                email: item.email,
                display_name: item.display_name,
                total: item.total,
                failed: item.failed,
                latest_at: item.latest_at,
            })
            .collect(),
        top_actions: top_actions.into_iter().map(summary_item).take(20).collect(),
    })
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

fn breakdown_item(
    record: crate::repositories::user_action_log_repo::UserActionBreakdownRecord,
) -> UserActionBreakdownItem {
    UserActionBreakdownItem {
        key: record.key,
        total: record.total,
        failed: record.failed,
    }
}
