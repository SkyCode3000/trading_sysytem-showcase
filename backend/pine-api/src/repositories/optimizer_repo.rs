//! Optimizer run repository.

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerRunRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub name: Option<String>,
    pub status: String,
    pub request: Value,
    pub result: Option<Value>,
    pub total_configs: Option<i64>,
    pub execution_time_ms: Option<i64>,
    pub created_at: DateTime<Utc>,
}

pub struct OptimizerRepository {
    pool: PgPool,
}

impl OptimizerRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_run(
        &self,
        user_id: Uuid,
        name: Option<&str>,
        request: &Value,
        result: Option<&Value>,
        total_configs: Option<i64>,
        execution_time_ms: Option<i64>,
    ) -> Result<OptimizerRunRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let status = "completed";
        let now = Utc::now();
        sqlx::query(
            r#"
            INSERT INTO optimizer_runs
                (id, user_id, name, status, request, result, total_configs, execution_time_ms, created_at)
            VALUES
                ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(name)
        .bind(status)
        .bind(request)
        .bind(result)
        .bind(total_configs)
        .bind(execution_time_ms)
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(OptimizerRunRecord {
            id,
            user_id,
            name: name.map(|s| s.to_string()),
            status: status.to_string(),
            request: request.clone(),
            result: result.cloned(),
            total_configs,
            execution_time_ms,
            created_at: now,
        })
    }

    pub async fn list_runs(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<OptimizerRunRecord>, sqlx::Error> {
        let limit = limit.max(1).min(200);
        sqlx::query_as::<_, OptimizerRunRecord>(
            r#"
            SELECT id, user_id, name, status, request, result, total_configs, execution_time_ms, created_at
            FROM optimizer_runs
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(user_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn get_run(
        &self,
        user_id: Uuid,
        run_id: Uuid,
    ) -> Result<Option<OptimizerRunRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerRunRecord>(
            r#"
            SELECT id, user_id, name, status, request, result, total_configs, execution_time_ms, created_at
            FROM optimizer_runs
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(run_id)
        .fetch_optional(&self.pool)
        .await
    }
}
