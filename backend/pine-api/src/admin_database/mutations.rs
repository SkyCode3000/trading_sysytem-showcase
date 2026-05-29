use serde_json::{Map, Value};

use crate::error::ApiError;
use crate::state::AppState;

use super::catalog::{list_columns, resolve_table};
use super::models::{
    AdminDatabaseColumn, AdminDatabaseCreateRowRequest, AdminDatabaseDeleteRowRequest,
    AdminDatabaseMutationResponse, AdminDatabaseRow, AdminDatabaseUpdateCellRequest,
    TableReference,
};
use super::rows::row_to_database_row;
use super::sql::{primary_key_json_expression, primary_key_where_clause, quote_ident};

pub(super) async fn update_cell(
    state: &AppState,
    schema: &str,
    table: &str,
    request: AdminDatabaseUpdateCellRequest,
) -> Result<AdminDatabaseMutationResponse, ApiError> {
    let table_ref = resolve_table(state, schema, table).await?;
    ensure_table_writable(&table_ref)?;
    ensure_has_primary_key(&table_ref)?;
    let columns = list_columns(state, &table_ref).await?;
    let column = columns
        .iter()
        .find(|column| column.name == request.column)
        .ok_or_else(|| ApiError::invalid_request("Unknown column"))?;
    if !column.editable {
        return Err(ApiError::forbidden("This column is read-only"));
    }
    let primary_key = validate_primary_key(&table_ref, request.primary_key)?;
    let mut patch = Map::new();
    patch.insert(column.name.clone(), request.value);
    let row =
        execute_update_cell(state, &table_ref, column, Value::Object(patch), primary_key).await?;

    Ok(AdminDatabaseMutationResponse {
        table: table_ref.summary(),
        columns,
        row,
    })
}

pub(super) async fn create_row(
    state: &AppState,
    schema: &str,
    table: &str,
    request: AdminDatabaseCreateRowRequest,
) -> Result<AdminDatabaseMutationResponse, ApiError> {
    let table_ref = resolve_table(state, schema, table).await?;
    ensure_table_writable(&table_ref)?;
    let columns = list_columns(state, &table_ref).await?;
    let values = validate_insert_values(&columns, request.values)?;
    let row = execute_create_row(state, &table_ref, values).await?;

    Ok(AdminDatabaseMutationResponse {
        table: table_ref.summary(),
        columns,
        row,
    })
}

pub(super) async fn delete_row(
    state: &AppState,
    schema: &str,
    table: &str,
    request: AdminDatabaseDeleteRowRequest,
) -> Result<AdminDatabaseMutationResponse, ApiError> {
    let table_ref = resolve_table(state, schema, table).await?;
    ensure_table_writable(&table_ref)?;
    ensure_has_primary_key(&table_ref)?;
    let columns = list_columns(state, &table_ref).await?;
    let primary_key = validate_primary_key(&table_ref, request.primary_key)?;
    let row = execute_delete_row(state, &table_ref, primary_key).await?;

    Ok(AdminDatabaseMutationResponse {
        table: table_ref.summary(),
        columns,
        row,
    })
}

async fn execute_update_cell(
    state: &AppState,
    table_ref: &TableReference,
    column: &AdminDatabaseColumn,
    patch: Value,
    primary_key: Value,
) -> Result<AdminDatabaseRow, ApiError> {
    let qualified = table_ref.qualified_name();
    let set_column = quote_ident(&column.name);
    let where_clause = primary_key_where_clause("target", "key_row", &table_ref.primary_key);
    let pk_expr = primary_key_json_expression("target", &table_ref.primary_key);
    let sql = format!(
        "UPDATE {qualified} AS target \
         SET {set_column} = patch.{set_column} \
         FROM jsonb_populate_record(NULL::{qualified}, $1::jsonb) AS patch, \
              jsonb_populate_record(NULL::{qualified}, $2::jsonb) AS key_row \
         WHERE {where_clause} \
         RETURNING to_jsonb(target) AS row, {pk_expr} AS primary_key"
    );
    mutation_query_row(state, &sql, patch, primary_key).await
}

async fn execute_create_row(
    state: &AppState,
    table_ref: &TableReference,
    values: Map<String, Value>,
) -> Result<AdminDatabaseRow, ApiError> {
    let qualified = table_ref.qualified_name();
    let pk_expr = primary_key_json_expression("target", &table_ref.primary_key);
    if values.is_empty() {
        let sql = format!(
            "INSERT INTO {qualified} AS target DEFAULT VALUES \
             RETURNING to_jsonb(target) AS row, {pk_expr} AS primary_key"
        );
        let row = sqlx::query(&sql)
            .fetch_one(state.db().pool())
            .await
            .map_err(|error| ApiError::internal(error.to_string()))?;
        return row_to_database_row(row);
    }

    let columns = values
        .keys()
        .map(|key| quote_ident(key))
        .collect::<Vec<_>>();
    let column_list = columns.join(", ");
    let source_list = columns
        .iter()
        .map(|column| format!("payload.{column}"))
        .collect::<Vec<_>>()
        .join(", ");
    let sql = format!(
        "INSERT INTO {qualified} AS target ({column_list}) \
         SELECT {source_list} \
         FROM jsonb_populate_record(NULL::{qualified}, $1::jsonb) AS payload \
         RETURNING to_jsonb(target) AS row, {pk_expr} AS primary_key"
    );
    let row = sqlx::query(&sql)
        .bind(Value::Object(values))
        .fetch_one(state.db().pool())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    row_to_database_row(row)
}

async fn execute_delete_row(
    state: &AppState,
    table_ref: &TableReference,
    primary_key: Value,
) -> Result<AdminDatabaseRow, ApiError> {
    let qualified = table_ref.qualified_name();
    let where_clause = primary_key_where_clause("target", "key_row", &table_ref.primary_key);
    let pk_expr = primary_key_json_expression("target", &table_ref.primary_key);
    let sql = format!(
        "DELETE FROM {qualified} AS target \
         USING jsonb_populate_record(NULL::{qualified}, $1::jsonb) AS key_row \
         WHERE {where_clause} \
         RETURNING to_jsonb(target) AS row, {pk_expr} AS primary_key"
    );
    let row = sqlx::query(&sql)
        .bind(primary_key)
        .fetch_optional(state.db().pool())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Database row not found"))?;
    row_to_database_row(row)
}

async fn mutation_query_row(
    state: &AppState,
    sql: &str,
    value: Value,
    primary_key: Value,
) -> Result<AdminDatabaseRow, ApiError> {
    let row = sqlx::query(sql)
        .bind(value)
        .bind(primary_key)
        .fetch_optional(state.db().pool())
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Database row not found"))?;
    row_to_database_row(row)
}

fn validate_primary_key(table_ref: &TableReference, value: Value) -> Result<Value, ApiError> {
    let Value::Object(map) = value else {
        return Err(ApiError::invalid_request("Primary key must be an object"));
    };
    for key in map.keys() {
        if !table_ref.primary_key.iter().any(|pk| pk == key) {
            return Err(ApiError::invalid_request(
                "Primary key contains an unknown column",
            ));
        }
    }
    for key in &table_ref.primary_key {
        if !map.contains_key(key) {
            return Err(ApiError::invalid_request("Primary key is incomplete"));
        }
    }
    Ok(Value::Object(map))
}

fn validate_insert_values(
    columns: &[AdminDatabaseColumn],
    values: Map<String, Value>,
) -> Result<Map<String, Value>, ApiError> {
    for key in values.keys() {
        let Some(column) = columns.iter().find(|column| &column.name == key) else {
            return Err(ApiError::invalid_request("Unknown column in row values"));
        };
        if !column.insertable {
            return Err(ApiError::forbidden(format!(
                "Column '{}' cannot be inserted",
                column.name
            )));
        }
    }
    Ok(values)
}

fn ensure_table_writable(table_ref: &TableReference) -> Result<(), ApiError> {
    if table_ref.writable() {
        return Ok(());
    }
    Err(ApiError::forbidden("This database relation is read-only"))
}

fn ensure_has_primary_key(table_ref: &TableReference) -> Result<(), ApiError> {
    if !table_ref.primary_key.is_empty() {
        return Ok(());
    }
    Err(ApiError::forbidden(
        "This table has no primary key; row update and delete are disabled",
    ))
}
