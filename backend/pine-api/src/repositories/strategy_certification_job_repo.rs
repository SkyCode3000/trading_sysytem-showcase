use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct StrategyCertificationJobRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub status: String,
    pub stage: String,
    pub stage_label: String,
    pub message: String,
    pub detail: Option<String>,
    pub progress: f64,
    pub stage_progress: Option<f64>,
    pub current_optimizer_run_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub payload: Value,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone)]
pub struct StrategyCertificationJobUpdate {
    pub status: String,
    pub stage: String,
    pub stage_label: String,
    pub message: String,
    pub detail: Option<String>,
    pub progress: f64,
    pub stage_progress: Option<f64>,
    pub current_optimizer_run_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub payload: Value,
    pub error: Option<String>,
    pub finished: bool,
}

pub struct StrategyCertificationJobRepository {
    pool: PgPool,
}

impl StrategyCertificationJobRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create(
        &self,
        user_id: Uuid,
        script_id: Uuid,
        payload: Value,
    ) -> Result<StrategyCertificationJobRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query_as::<_, StrategyCertificationJobRecord>(
            r#"
            INSERT INTO strategy_certification_jobs (
                id, user_id, script_id, status, stage, stage_label, message,
                detail, progress, stage_progress, current_optimizer_run_id,
                compile_job_id, payload, error, created_at, updated_at, finished_at
            )
            VALUES (
                $1, $2, $3, 'queued', 'queued', 'Queued', 'Certification queued.',
                NULL, 0, NULL, NULL, NULL, $4, NULL, $5, $5, NULL
            )
            RETURNING id, user_id, script_id, status, stage, stage_label, message,
                      detail, progress, stage_progress, current_optimizer_run_id,
                      compile_job_id, payload, error, created_at, updated_at, finished_at
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(script_id)
        .bind(payload)
        .bind(now)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn latest_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
    ) -> Result<Option<StrategyCertificationJobRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyCertificationJobRecord>(
            r#"
            SELECT id, user_id, script_id, status, stage, stage_label, message,
                   detail, progress, stage_progress, current_optimizer_run_id,
                   compile_job_id, payload, error, created_at, updated_at, finished_at
            FROM strategy_certification_jobs
            WHERE user_id = $1 AND script_id = $2
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn active_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
    ) -> Result<Option<StrategyCertificationJobRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyCertificationJobRecord>(
            r#"
            SELECT id, user_id, script_id, status, stage, stage_label, message,
                   detail, progress, stage_progress, current_optimizer_run_id,
                   compile_job_id, payload, error, created_at, updated_at, finished_at
            FROM strategy_certification_jobs
            WHERE user_id = $1
              AND script_id = $2
              AND status IN ('queued', 'running')
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn update(
        &self,
        job_id: Uuid,
        update: StrategyCertificationJobUpdate,
    ) -> Result<StrategyCertificationJobRecord, sqlx::Error> {
        let now = Utc::now();
        let finished_at = update.finished.then_some(now);
        sqlx::query_as::<_, StrategyCertificationJobRecord>(
            r#"
            UPDATE strategy_certification_jobs
            SET status = $2,
                stage = $3,
                stage_label = $4,
                message = $5,
                detail = $6,
                progress = $7,
                stage_progress = $8,
                current_optimizer_run_id = $9,
                compile_job_id = $10,
                payload = $11,
                error = $12,
                updated_at = $13,
                finished_at = COALESCE($14, finished_at)
            WHERE id = $1
            RETURNING id, user_id, script_id, status, stage, stage_label, message,
                      detail, progress, stage_progress, current_optimizer_run_id,
                      compile_job_id, payload, error, created_at, updated_at, finished_at
            "#,
        )
        .bind(job_id)
        .bind(update.status)
        .bind(update.stage)
        .bind(update.stage_label)
        .bind(update.message)
        .bind(update.detail)
        .bind(update.progress.clamp(0.0, 1.0))
        .bind(update.stage_progress.map(|value| value.clamp(0.0, 1.0)))
        .bind(update.current_optimizer_run_id)
        .bind(update.compile_job_id)
        .bind(update.payload)
        .bind(update.error)
        .bind(now)
        .bind(finished_at)
        .fetch_one(&self.pool)
        .await
    }
}
