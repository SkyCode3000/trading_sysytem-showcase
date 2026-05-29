use axum::{
    extract::{Query, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::error::ApiError;
use crate::handlers::{error_response, ErrorResponse};
use crate::observability::{ServerLogEntry, SqlQueryEntry};
use crate::state::AppState;

const API_MAX_LIMIT: usize = 5_000;

#[derive(Debug, Deserialize)]
pub struct AdminServerLogsQuery {
    pub limit: Option<usize>,
    pub level: Option<String>,
    pub target: Option<String>,
    pub search: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AdminSqlQueriesQuery {
    pub limit: Option<usize>,
    pub search: Option<String>,
    pub operation: Option<String>,
    pub success: Option<bool>,
    pub sort: Option<String>,
    pub direction: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AdminServerLogsResponse {
    pub generated_at: DateTime<Utc>,
    pub limit: usize,
    pub entries: Vec<ServerLogEntry>,
}

#[derive(Debug, Serialize)]
pub struct AdminSqlQueriesResponse {
    pub generated_at: DateTime<Utc>,
    pub limit: usize,
    pub sort: String,
    pub direction: String,
    pub entries: Vec<SqlQueryEntry>,
}

pub async fn admin_server_logs(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<AdminServerLogsQuery>,
) -> Result<Json<AdminServerLogsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_READ)
        .map_err(error_response)?;

    let snapshot = state.observability().server_logs_snapshot();
    let limit = query
        .limit
        .unwrap_or(snapshot.limit)
        .clamp(1, API_MAX_LIMIT);
    let search = normalize_filter(query.search.as_deref());
    let target = normalize_filter(query.target.as_deref());
    let level = normalize_filter(query.level.as_deref()).map(|value| value.to_ascii_uppercase());
    let mut entries = snapshot.entries;

    entries.retain(|entry| {
        level
            .as_ref()
            .is_none_or(|level| entry.level.eq_ignore_ascii_case(level))
            && target
                .as_ref()
                .is_none_or(|target| entry.target.to_ascii_lowercase().contains(target))
            && search.as_ref().is_none_or(|search| {
                entry.message.to_ascii_lowercase().contains(search)
                    || entry.target.to_ascii_lowercase().contains(search)
                    || entry
                        .fields
                        .to_string()
                        .to_ascii_lowercase()
                        .contains(search)
            })
    });
    entries.sort_by(|left, right| right.id.cmp(&left.id));
    entries.truncate(limit);

    Ok(Json(AdminServerLogsResponse {
        generated_at: Utc::now(),
        limit: snapshot.limit,
        entries,
    }))
}

pub async fn admin_sql_queries(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<AdminSqlQueriesQuery>,
) -> Result<Json<AdminSqlQueriesResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_READ)
        .map_err(error_response)?;

    let snapshot = state.observability().sql_queries_snapshot();
    let limit = query
        .limit
        .unwrap_or(snapshot.limit)
        .clamp(1, API_MAX_LIMIT);
    let search = normalize_filter(query.search.as_deref());
    let operation =
        normalize_filter(query.operation.as_deref()).map(|value| value.to_ascii_uppercase());
    let sort = query.sort.unwrap_or_else(|| "timestamp".to_string());
    let direction = if query
        .direction
        .as_deref()
        .is_some_and(|value| value.eq_ignore_ascii_case("asc"))
    {
        "asc".to_string()
    } else {
        "desc".to_string()
    };
    let mut entries = snapshot.entries;

    entries.retain(|entry| {
        operation
            .as_ref()
            .is_none_or(|operation| entry.operation.eq_ignore_ascii_case(operation))
            && query.success.is_none_or(|success| entry.success == success)
            && search.as_ref().is_none_or(|search| {
                entry.statement.to_ascii_lowercase().contains(search)
                    || entry
                        .summary
                        .as_deref()
                        .unwrap_or_default()
                        .to_ascii_lowercase()
                        .contains(search)
                    || entry.target.to_ascii_lowercase().contains(search)
            })
    });
    sort_sql_entries(&mut entries, &sort, &direction)
        .map_err(|message| error_response(ApiError::invalid_request(message)))?;
    entries.truncate(limit);

    Ok(Json(AdminSqlQueriesResponse {
        generated_at: Utc::now(),
        limit: snapshot.limit,
        sort,
        direction,
        entries,
    }))
}

fn normalize_filter(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.to_ascii_lowercase())
}

fn sort_sql_entries(
    entries: &mut [SqlQueryEntry],
    sort: &str,
    direction: &str,
) -> Result<(), String> {
    match sort {
        "timestamp" | "duration_ms" | "rows_affected" | "rows_returned" | "operation" => {}
        other => return Err(format!("Unsupported SQL history sort: {other}")),
    }

    entries.sort_by(|left, right| {
        let ordering = match sort {
            "duration_ms" => cmp_opt_f64(left.duration_ms, right.duration_ms),
            "rows_affected" => left.rows_affected.cmp(&right.rows_affected),
            "rows_returned" => left.rows_returned.cmp(&right.rows_returned),
            "operation" => left.operation.cmp(&right.operation),
            _ => left.id.cmp(&right.id),
        };
        if direction == "asc" {
            ordering
        } else {
            ordering.reverse()
        }
    });
    Ok(())
}

fn cmp_opt_f64(left: Option<f64>, right: Option<f64>) -> std::cmp::Ordering {
    match (left, right) {
        (Some(left), Some(right)) => left
            .partial_cmp(&right)
            .unwrap_or(std::cmp::Ordering::Equal),
        (Some(_), None) => std::cmp::Ordering::Greater,
        (None, Some(_)) => std::cmp::Ordering::Less,
        (None, None) => std::cmp::Ordering::Equal,
    }
}
