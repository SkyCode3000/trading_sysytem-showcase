use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct OpsExecutionRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub capability_id: String,
    pub capability_kind: String,
    pub surface: String,
    pub risk_level: String,
    pub request_id: Option<String>,
    pub status: String,
    pub params_preview: Value,
    pub result: Option<Value>,
    pub result_preview: Option<Value>,
    pub error_message: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

pub struct OpsExecutionRepository {
    pool: PgPool,
}

pub struct CreateOpsExecutionParams<'a> {
    pub user_id: Uuid,
    pub capability_id: &'a str,
    pub capability_kind: &'a str,
    pub surface: &'a str,
    pub risk_level: &'a str,
    pub request_id: Option<&'a str>,
    pub params_preview: &'a Value,
}

pub struct CompleteOpsExecutionParams<'a> {
    pub id: Uuid,
    pub status: &'a str,
    pub result: Option<&'a Value>,
    pub result_preview: Option<&'a Value>,
    pub error_message: Option<&'a str>,
}

impl OpsExecutionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_started(
        &self,
        params: CreateOpsExecutionParams<'_>,
    ) -> Result<OpsExecutionRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO ops_executions (
                id,
                user_id,
                capability_id,
                capability_kind,
                surface,
                risk_level,
                request_id,
                status,
                params_preview
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, 'started', $8)
            RETURNING
                id,
                user_id,
                capability_id,
                capability_kind,
                surface,
                risk_level,
                request_id,
                status,
                params_preview,
                result,
                result_preview,
                error_message,
                created_at,
                updated_at,
                finished_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.capability_id)
        .bind(params.capability_kind)
        .bind(params.surface)
        .bind(params.risk_level)
        .bind(params.request_id)
        .bind(params.params_preview)
        .fetch_one(&self.pool)
        .await?;

        row_to_ops_execution(row)
    }

    pub async fn find_by_request_id(
        &self,
        user_id: Uuid,
        request_id: &str,
    ) -> Result<Option<OpsExecutionRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                capability_id,
                capability_kind,
                surface,
                risk_level,
                request_id,
                status,
                params_preview,
                result,
                result_preview,
                error_message,
                created_at,
                updated_at,
                finished_at
            FROM ops_executions
            WHERE user_id = $1
              AND request_id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(request_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_ops_execution).transpose()
    }

    pub async fn get_owned(
        &self,
        user_id: Uuid,
        id: Uuid,
    ) -> Result<Option<OpsExecutionRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                capability_id,
                capability_kind,
                surface,
                risk_level,
                request_id,
                status,
                params_preview,
                result,
                result_preview,
                error_message,
                created_at,
                updated_at,
                finished_at
            FROM ops_executions
            WHERE user_id = $1
              AND id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_ops_execution).transpose()
    }

    pub async fn list_recent(
        &self,
        user_id: Uuid,
        limit: i64,
        surface: Option<&str>,
    ) -> Result<Vec<OpsExecutionRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                capability_id,
                capability_kind,
                surface,
                risk_level,
                request_id,
                status,
                params_preview,
                result,
                result_preview,
                error_message,
                created_at,
                updated_at,
                finished_at
            FROM ops_executions
            WHERE user_id = $1
              AND ($2::text IS NULL OR surface = $2)
            ORDER BY created_at DESC
            LIMIT $3
            "#,
        )
        .bind(user_id)
        .bind(surface)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_ops_execution).collect()
    }

    pub async fn complete(
        &self,
        params: CompleteOpsExecutionParams<'_>,
    ) -> Result<OpsExecutionRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE ops_executions
            SET
                status = $2,
                result = $3,
                result_preview = $4,
                error_message = $5,
                updated_at = now(),
                finished_at = now()
            WHERE id = $1
            RETURNING
                id,
                user_id,
                capability_id,
                capability_kind,
                surface,
                risk_level,
                request_id,
                status,
                params_preview,
                result,
                result_preview,
                error_message,
                created_at,
                updated_at,
                finished_at
            "#,
        )
        .bind(params.id)
        .bind(params.status)
        .bind(params.result)
        .bind(params.result_preview)
        .bind(params.error_message)
        .fetch_one(&self.pool)
        .await?;

        row_to_ops_execution(row)
    }
}

fn row_to_ops_execution(row: sqlx::postgres::PgRow) -> Result<OpsExecutionRecord, sqlx::Error> {
    Ok(OpsExecutionRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        capability_id: row.get("capability_id"),
        capability_kind: row.get("capability_kind"),
        surface: row.get("surface"),
        risk_level: row.get("risk_level"),
        request_id: row.get("request_id"),
        status: row.get("status"),
        params_preview: row.get("params_preview"),
        result: row.get("result"),
        result_preview: row.get("result_preview"),
        error_message: row.get("error_message"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
        finished_at: row.get("finished_at"),
    })
}
