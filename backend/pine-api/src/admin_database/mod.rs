mod audit;
mod catalog;
mod models;
mod mutations;
mod rows;
mod sql;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde_json::json;

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::handlers::{error_response, ErrorResponse};
use crate::state::AppState;

use self::audit::record_database_action;
use self::catalog::list_tables;
use self::models::{
    AdminDatabaseCreateRowRequest, AdminDatabaseDeleteRowRequest, AdminDatabaseMutationResponse,
    AdminDatabaseRowsQuery, AdminDatabaseRowsResponse, AdminDatabaseTablesResponse,
    AdminDatabaseUpdateCellRequest,
};
use self::mutations::{create_row, delete_row, update_cell};
use self::rows::database_rows;

pub async fn admin_database_tables(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AdminDatabaseTablesResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_READ)
        .map_err(error_response)?;
    list_tables(&state)
        .await
        .map(|tables| {
            Json(AdminDatabaseTablesResponse {
                generated_at: Utc::now(),
                tables,
            })
        })
        .map_err(error_response)
}

pub async fn admin_database_rows(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((schema, table)): Path<(String, String)>,
    Query(query): Query<AdminDatabaseRowsQuery>,
) -> Result<Json<AdminDatabaseRowsResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_READ)
        .map_err(error_response)?;
    database_rows(&state, &schema, &table, query)
        .await
        .map(Json)
        .map_err(error_response)
}

pub async fn admin_database_update_cell(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((schema, table)): Path<(String, String)>,
    Json(request): Json<AdminDatabaseUpdateCellRequest>,
) -> Result<Json<AdminDatabaseMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_MAINTAIN)
        .map_err(error_response)?;
    let column_name = request.column.clone();
    let response = update_cell(&state, &schema, &table, request).await;
    if let Ok(response) = response.as_ref() {
        record_database_action(
            &state,
            auth.id,
            "database.cell_update",
            &response.table,
            Some(json!({ "column": column_name, "operation": "cell_update" })),
        )
        .await;
    }
    response.map(Json).map_err(error_response)
}

pub async fn admin_database_create_row(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((schema, table)): Path<(String, String)>,
    Json(request): Json<AdminDatabaseCreateRowRequest>,
) -> Result<Json<AdminDatabaseMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_MAINTAIN)
        .map_err(error_response)?;
    let response = create_row(&state, &schema, &table, request).await;
    if let Ok(response) = response.as_ref() {
        record_database_action(
            &state,
            auth.id,
            "database.row_create",
            &response.table,
            Some(json!({ "operation": "row_create" })),
        )
        .await;
    }
    response.map(Json).map_err(error_response)
}

pub async fn admin_database_delete_row(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((schema, table)): Path<(String, String)>,
    Json(request): Json<AdminDatabaseDeleteRowRequest>,
) -> Result<Json<AdminDatabaseMutationResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_MAINTAIN)
        .map_err(error_response)?;
    let response = delete_row(&state, &schema, &table, request).await;
    if let Ok(response) = response.as_ref() {
        record_database_action(
            &state,
            auth.id,
            "database.row_delete",
            &response.table,
            Some(json!({ "operation": "row_delete" })),
        )
        .await;
    }
    response.map(Json).map_err(error_response)
}
