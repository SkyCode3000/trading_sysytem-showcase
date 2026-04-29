//! Optimizer run repository.

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

mod types;

pub use types::OptimizerRunRecord;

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
        trigger_source: &str,
        schedule_id: Option<Uuid>,
        request: &Value,
        total_configs: Option<i64>,
    ) -> Result<OptimizerRunRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let status = "queued";
        let now = Utc::now();
        sqlx::query(
            r#"
            INSERT INTO optimizer_runs
                (
                    id, user_id, name, trigger_source, schedule_id, status, request, result, total_configs,
                    execution_time_ms, created_at, queued_at, updated_at,
                    processed_configs, progress, error, started_at, finished_at
                )
            VALUES
                ($1, $2, $3, $4, $5, $6, $7, NULL, $8, NULL, $9, $9, $9, 0, 0, NULL, NULL, NULL)
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(name)
        .bind(trigger_source)
        .bind(schedule_id)
        .bind(status)
        .bind(request)
        .bind(total_configs)
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(OptimizerRunRecord {
            id,
            user_id,
            name: name.map(|s| s.to_string()),
            trigger_source: trigger_source.to_string(),
            schedule_id,
            status: status.to_string(),
            request: request.clone(),
            result: None,
            total_configs,
            execution_time_ms: None,
            created_at: now,
            queued_at: now,
            started_at: None,
            finished_at: None,
            updated_at: now,
            processed_configs: Some(0),
            progress: Some(0.0),
            error: None,
        })
    }

    pub async fn update_status(
        &self,
        run_id: Uuid,
        status: &str,
        started_at: Option<DateTime<Utc>>,
        finished_at: Option<DateTime<Utc>>,
        error: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            UPDATE optimizer_runs
            SET status = $2,
                started_at = COALESCE($3, started_at),
                finished_at = COALESCE($4, finished_at),
                error = COALESCE($5, error),
                updated_at = $6
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(status)
        .bind(started_at)
        .bind(finished_at)
        .bind(error)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn update_progress(
        &self,
        run_id: Uuid,
        processed_configs: i64,
        total_configs: Option<i64>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        let progress = total_configs
            .and_then(|total| (total > 0).then_some(processed_configs as f64 / total as f64))
            .unwrap_or(0.0);
        sqlx::query(
            r#"
            UPDATE optimizer_runs
            SET processed_configs = $2,
                total_configs = COALESCE($3, total_configs),
                progress = $4,
                updated_at = $5
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(processed_configs)
        .bind(total_configs)
        .bind(progress)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn update_checkpoint(
        &self,
        run_id: Uuid,
        checkpoint: &Value,
        processed_configs: i64,
        total_configs: Option<i64>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        let progress = total_configs
            .and_then(|total| (total > 0).then_some(processed_configs as f64 / total as f64))
            .unwrap_or(0.0);
        sqlx::query(
            r#"
            UPDATE optimizer_runs
            SET result = $2,
                processed_configs = $3,
                total_configs = COALESCE($4, total_configs),
                progress = $5,
                updated_at = $6
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(checkpoint)
        .bind(processed_configs)
        .bind(total_configs)
        .bind(progress)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn complete_run(
        &self,
        run_id: Uuid,
        result: &Value,
        processed_configs: i64,
        total_configs: i64,
        execution_time_ms: i64,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            UPDATE optimizer_runs
            SET status = 'completed',
                result = $2,
                processed_configs = $3,
                total_configs = $4,
                progress = 1.0,
                execution_time_ms = $5,
                finished_at = $6,
                updated_at = $6
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(result)
        .bind(processed_configs)
        .bind(total_configs)
        .bind(execution_time_ms)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn mark_interrupted_runs_after_restart(&self) -> Result<u64, sqlx::Error> {
        let now = Utc::now();

        let queued = sqlx::query(
            r#"
            UPDATE optimizer_runs
            SET status = 'failed',
                error = COALESCE(
                    error,
                    'Backend restarted before this queued optimizer run could start'
                ),
                finished_at = COALESCE(finished_at, $1),
                updated_at = $1
            WHERE status = 'queued'
            "#,
        )
        .bind(now)
        .execute(&self.pool)
        .await?
        .rows_affected();

        let active = sqlx::query(
            r#"
            UPDATE optimizer_runs
            SET status = 'failed',
                error = COALESCE(
                    error,
                    'Backend restarted while this optimizer run was active. Repeat the run to resume from checkpoint.'
                ),
                finished_at = COALESCE(finished_at, $1),
                updated_at = $1
            WHERE status IN ('running', 'canceling')
            "#,
        )
        .bind(now)
        .execute(&self.pool)
        .await?
        .rows_affected();

        Ok(queued + active)
    }

    pub async fn list_runs(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<OptimizerRunRecord>, sqlx::Error> {
        let limit = limit.max(1).min(200);
        sqlx::query_as::<_, OptimizerRunRecord>(
            r#"
            SELECT id, user_id, name, status, request, result, total_configs, execution_time_ms,
                   trigger_source, schedule_id,
                   created_at, queued_at, started_at, finished_at, updated_at,
                   processed_configs, progress, error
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
            SELECT id, user_id, name, status, request, result, total_configs, execution_time_ms,
                   trigger_source, schedule_id,
                   created_at, queued_at, started_at, finished_at, updated_at,
                   processed_configs, progress, error
            FROM optimizer_runs
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(run_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn latest_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
    ) -> Result<Option<OptimizerRunRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerRunRecord>(
            r#"
            SELECT id, user_id, name, status, request, result, total_configs, execution_time_ms,
                   trigger_source, schedule_id,
                   created_at, queued_at, started_at, finished_at, updated_at,
                   processed_configs, progress, error
            FROM optimizer_runs
            WHERE user_id = $1
              AND request->>'script_id' = $2
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(script_id.to_string())
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn delete_run(&self, user_id: Uuid, run_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM optimizer_runs
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(run_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    pub async fn average_completed_execution_ms(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Option<i64>, sqlx::Error> {
        let limit = limit.max(1).min(200);
        sqlx::query_scalar::<_, Option<f64>>(
            r#"
            SELECT AVG(execution_time_ms::double precision)
            FROM (
                SELECT execution_time_ms
                FROM optimizer_runs
                WHERE user_id = $1
                  AND status = 'completed'
                  AND execution_time_ms IS NOT NULL
                ORDER BY finished_at DESC NULLS LAST
                LIMIT $2
            ) recent
            "#,
        )
        .bind(user_id)
        .bind(limit)
        .fetch_one(&self.pool)
        .await
        .map(|value| value.map(|avg| avg.round() as i64))
    }
}
