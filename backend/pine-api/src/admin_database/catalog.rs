use sqlx::Row;

use crate::error::ApiError;
use crate::state::AppState;

use super::models::{AdminDatabaseColumn, AdminDatabaseTableSummary, TableReference};
use super::sql::i64_to_u64;

pub(super) async fn list_tables(
    state: &AppState,
) -> Result<Vec<AdminDatabaseTableSummary>, ApiError> {
    let rows = sqlx::query(
        r#"
        SELECT n.nspname AS schema_name,
               c.relname AS table_name,
               c.relkind::text AS relkind,
               GREATEST(COALESCE(s.n_live_tup, c.reltuples::bigint), 0)::bigint AS estimated_rows,
               pg_total_relation_size(c.oid)::bigint AS total_size_bytes,
               obj_description(c.oid, 'pg_class') AS comment,
               COALESCE(pk.primary_key, ARRAY[]::text[]) AS primary_key
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
        LEFT JOIN LATERAL (
            SELECT array_agg(a.attname ORDER BY key.ord) AS primary_key
            FROM pg_index i
            JOIN unnest(i.indkey) WITH ORDINALITY AS key(attnum, ord) ON true
            JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = key.attnum
            WHERE i.indrelid = c.oid AND i.indisprimary
        ) pk ON true
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND n.nspname NOT LIKE 'pg_toast%'
          AND c.relkind IN ('r', 'p', 'v', 'm')
        ORDER BY n.nspname, c.relname
        "#,
    )
    .fetch_all(state.db().pool())
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    rows.into_iter()
        .map(table_reference_from_row)
        .map(|result| result.map(|table| table.summary()))
        .collect()
}

pub(super) async fn resolve_table(
    state: &AppState,
    schema: &str,
    table: &str,
) -> Result<TableReference, ApiError> {
    let row = sqlx::query(
        r#"
        SELECT n.nspname AS schema_name,
               c.relname AS table_name,
               c.relkind::text AS relkind,
               GREATEST(COALESCE(s.n_live_tup, c.reltuples::bigint), 0)::bigint AS estimated_rows,
               pg_total_relation_size(c.oid)::bigint AS total_size_bytes,
               obj_description(c.oid, 'pg_class') AS comment,
               COALESCE(pk.primary_key, ARRAY[]::text[]) AS primary_key
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
        LEFT JOIN LATERAL (
            SELECT array_agg(a.attname ORDER BY key.ord) AS primary_key
            FROM pg_index i
            JOIN unnest(i.indkey) WITH ORDINALITY AS key(attnum, ord) ON true
            JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = key.attnum
            WHERE i.indrelid = c.oid AND i.indisprimary
        ) pk ON true
        WHERE n.nspname = $1
          AND c.relname = $2
          AND n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND n.nspname NOT LIKE 'pg_toast%'
          AND c.relkind IN ('r', 'p', 'v', 'm')
        "#,
    )
    .bind(schema)
    .bind(table)
    .fetch_optional(state.db().pool())
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?
    .ok_or_else(|| ApiError::not_found("Database table not found"))?;

    table_reference_from_row(row)
}

pub(super) async fn list_columns(
    state: &AppState,
    table_ref: &TableReference,
) -> Result<Vec<AdminDatabaseColumn>, ApiError> {
    let rows = sqlx::query(
        r#"
        WITH pk AS (
            SELECT key.attnum
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
            JOIN unnest(i.indkey) WITH ORDINALITY AS key(attnum, ord) ON true
            WHERE n.nspname = $1 AND c.relname = $2
        )
        SELECT a.attname AS column_name,
               format_type(a.atttypid, a.atttypmod) AS data_type,
               t.typname AS udt_name,
               a.attnum::int AS ordinal_position,
               NOT a.attnotnull AS nullable,
               pg_get_expr(ad.adbin, ad.adrelid) AS default_value,
               EXISTS (SELECT 1 FROM pk WHERE pk.attnum = a.attnum) AS primary_key,
               a.attidentity <> '' AS identity,
               a.attgenerated <> '' AS generated,
               col_description(a.attrelid, a.attnum) AS comment
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid
        JOIN pg_type t ON t.oid = a.atttypid
        LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
        WHERE n.nspname = $1
          AND c.relname = $2
          AND a.attnum > 0
          AND NOT a.attisdropped
        ORDER BY a.attnum
        "#,
    )
    .bind(&table_ref.schema)
    .bind(&table_ref.table)
    .fetch_all(state.db().pool())
    .await
    .map_err(|error| ApiError::internal(error.to_string()))?;

    rows.into_iter()
        .map(|row| {
            let primary_key: bool = row.get("primary_key");
            let identity: bool = row.get("identity");
            let generated: bool = row.get("generated");
            let editable = table_ref.writable() && !primary_key && !identity && !generated;
            let insertable = table_ref.writable() && !identity && !generated;
            Ok(AdminDatabaseColumn {
                name: row.get("column_name"),
                data_type: row.get("data_type"),
                udt_name: row.get("udt_name"),
                ordinal_position: row.get("ordinal_position"),
                nullable: row.get("nullable"),
                default_value: row.get("default_value"),
                primary_key,
                identity,
                generated,
                editable,
                insertable,
                comment: row.get("comment"),
            })
        })
        .collect()
}

fn table_reference_from_row(row: sqlx::postgres::PgRow) -> Result<TableReference, ApiError> {
    let estimated_rows = i64_to_u64(row.get("estimated_rows"));
    let total_size_bytes = i64_to_u64(row.get("total_size_bytes"));
    Ok(TableReference {
        schema: row.get("schema_name"),
        table: row.get("table_name"),
        relkind: row.get("relkind"),
        estimated_rows,
        total_size_bytes,
        primary_key: row.get("primary_key"),
        comment: row.get("comment"),
    })
}
