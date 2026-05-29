use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::sql::qualified_name;

pub(super) const DEFAULT_PAGE_LIMIT: i64 = 100;
pub(super) const MAX_PAGE_LIMIT: i64 = 500;

#[derive(Debug, Serialize)]
pub struct AdminDatabaseTablesResponse {
    pub generated_at: DateTime<Utc>,
    pub tables: Vec<AdminDatabaseTableSummary>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AdminDatabaseTableSummary {
    pub schema: String,
    pub table: String,
    pub table_type: String,
    pub readable: bool,
    pub writable: bool,
    pub estimated_rows: u64,
    pub total_size_bytes: u64,
    pub primary_key: Vec<String>,
    pub comment: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AdminDatabaseColumn {
    pub name: String,
    pub data_type: String,
    pub udt_name: String,
    pub ordinal_position: i32,
    pub nullable: bool,
    pub default_value: Option<String>,
    pub primary_key: bool,
    pub identity: bool,
    pub generated: bool,
    pub editable: bool,
    pub insertable: bool,
    pub comment: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AdminDatabaseRowsResponse {
    pub generated_at: DateTime<Utc>,
    pub table: AdminDatabaseTableSummary,
    pub columns: Vec<AdminDatabaseColumn>,
    pub rows: Vec<AdminDatabaseRow>,
    pub total_rows: u64,
    pub limit: i64,
    pub offset: i64,
    pub sort: Option<String>,
    pub direction: String,
    pub search: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AdminDatabaseRow {
    pub row: Value,
    pub primary_key: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct AdminDatabaseRowsQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub sort: Option<String>,
    pub direction: Option<String>,
    pub search: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AdminDatabaseUpdateCellRequest {
    pub primary_key: Value,
    pub column: String,
    pub value: Value,
}

#[derive(Debug, Deserialize)]
pub struct AdminDatabaseCreateRowRequest {
    #[serde(default)]
    pub values: Map<String, Value>,
}

#[derive(Debug, Deserialize)]
pub struct AdminDatabaseDeleteRowRequest {
    pub primary_key: Value,
}

#[derive(Debug, Serialize)]
pub struct AdminDatabaseMutationResponse {
    pub table: AdminDatabaseTableSummary,
    pub columns: Vec<AdminDatabaseColumn>,
    pub row: AdminDatabaseRow,
}

#[derive(Debug, Clone)]
pub(super) struct TableReference {
    pub(super) schema: String,
    pub(super) table: String,
    pub(super) relkind: String,
    pub(super) estimated_rows: u64,
    pub(super) total_size_bytes: u64,
    pub(super) primary_key: Vec<String>,
    pub(super) comment: Option<String>,
}

impl TableReference {
    pub(super) fn table_type(&self) -> String {
        match self.relkind.as_str() {
            "r" => "table",
            "p" => "partitioned_table",
            "v" => "view",
            "m" => "materialized_view",
            _ => "other",
        }
        .to_string()
    }

    pub(super) fn writable(&self) -> bool {
        matches!(self.relkind.as_str(), "r" | "p")
    }

    pub(super) fn summary(&self) -> AdminDatabaseTableSummary {
        AdminDatabaseTableSummary {
            schema: self.schema.clone(),
            table: self.table.clone(),
            table_type: self.table_type(),
            readable: true,
            writable: self.writable(),
            estimated_rows: self.estimated_rows,
            total_size_bytes: self.total_size_bytes,
            primary_key: self.primary_key.clone(),
            comment: self.comment.clone(),
        }
    }

    pub(super) fn qualified_name(&self) -> String {
        qualified_name(&self.schema, &self.table)
    }
}
