use chrono::Utc;
use serde_json::Value;
use sqlx::Row;

use crate::error::ApiError;
use crate::state::AppState;

use super::catalog::{list_columns, resolve_table};
use super::models::{
    AdminDatabaseColumn, AdminDatabaseRow, AdminDatabaseRowsQuery, AdminDatabaseRowsResponse,
    TableReference, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT,
};
use super::sql::{i64_to_u64, primary_key_json_expression, quote_ident};

pub(super) async fn database_rows(
    state: &AppState,
    schema: &str,
    table: &str,
    query: AdminDatabaseRowsQuery,
) -> Result<AdminDatabaseRowsResponse, ApiError> {
    let table_ref = resolve_table(state, schema, table).await?;
    let columns = list_columns(state, &table_ref).await?;
    let limit = query
        .limit
        .unwrap_or(DEFAULT_PAGE_LIMIT)
        .clamp(1, MAX_PAGE_LIMIT);
    let offset = query.offset.unwrap_or(0).max(0);
    let search = query
        .search
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    let direction = match query.direction.as_deref().map(str::to_ascii_lowercase) {
        Some(value) if value == "desc" => "desc".to_string(),
        _ => "asc".to_string(),
    };
    let sort = resolve_sort_column(query.sort.as_deref(), &table_ref, &columns);
    let rows = fetch_rows(
        state,
        &table_ref,
        &columns,
        limit,
        offset,
        sort.as_deref(),
        &direction,
        search.as_deref(),
    )
    .await?;
    let total_rows = count_rows(state, &table_ref, search.as_deref()).await?;

    Ok(AdminDatabaseRowsResponse {
        generated_at: Utc::now(),
        table: table_ref.summary(),
        columns,
        rows,
        total_rows,
        limit,
        offset,
        sort,
        direction,
        search,
    })
}

pub(super) fn row_to_database_row(
    row: sqlx::postgres::PgRow,
) -> Result<AdminDatabaseRow, ApiError> {
    Ok(AdminDatabaseRow {
        row: row
            .try_get::<Value, _>("row")
            .map_err(|error| ApiError::internal(error.to_string()))?,
        primary_key: row
            .try_get::<Option<Value>, _>("primary_key")
            .map_err(|error| ApiError::internal(error.to_string()))?,
    })
}

async fn fetch_rows(
    state: &AppState,
    table_ref: &TableReference,
    columns: &[AdminDatabaseColumn],
    limit: i64,
    offset: i64,
    sort: Option<&str>,
    direction: &str,
    search: Option<&str>,
) -> Result<Vec<AdminDatabaseRow>, ApiError> {
    if columns.is_empty() {
        return Ok(Vec::new());
    }
    let qualified = table_ref.qualified_name();
    let pk_expr = primary_key_json_expression("page_row", &table_ref.primary_key);
    let sort_column = sort
        .map(quote_ident)
        .unwrap_or_else(|| quote_ident(&columns[0].name));
    let direction_sql = if direction == "desc" { "DESC" } else { "ASC" };
    let sql = format!(
        "SELECT to_jsonb(page_row) AS row, {pk_expr} AS primary_key \
         FROM ( \
             SELECT * \
             FROM {qualified} AS base_row \
             WHERE ($1::text = '' OR to_jsonb(base_row)::text ILIKE $2::text) \
             ORDER BY base_row.{sort_column} {direction_sql} NULLS LAST \
             LIMIT $3 OFFSET $4 \
         ) AS page_row"
    );
    let search_term = search.unwrap_or("");
    let search_like = format!("%{search_term}%");
    let rows = sqlx::query(&sql)
        .bind(search_term)
        .bind(search_like)
        .bind(limit)
        .bind(offset)
        .fetch_all(state.db().pool())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;

    rows.into_iter().map(row_to_database_row).collect()
}

async fn count_rows(
    state: &AppState,
    table_ref: &TableReference,
    search: Option<&str>,
) -> Result<u64, ApiError> {
    let qualified = table_ref.qualified_name();
    let sql = format!(
        "SELECT COUNT(*)::bigint AS total \
         FROM {qualified} AS base_row \
         WHERE ($1::text = '' OR to_jsonb(base_row)::text ILIKE $2::text)"
    );
    let search_term = search.unwrap_or("");
    let search_like = format!("%{search_term}%");
    let row = sqlx::query(&sql)
        .bind(search_term)
        .bind(search_like)
        .fetch_one(state.db().pool())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(i64_to_u64(row.get("total")))
}

fn resolve_sort_column(
    requested: Option<&str>,
    table_ref: &TableReference,
    columns: &[AdminDatabaseColumn],
) -> Option<String> {
    let requested = requested.and_then(|value| {
        columns
            .iter()
            .find(|column| column.name == value)
            .map(|column| column.name.clone())
    });
    requested.or_else(|| {
        table_ref
            .primary_key
            .first()
            .and_then(|pk| columns.iter().find(|column| &column.name == pk))
            .map(|column| column.name.clone())
    })
}
