use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct StrategyCertificationEventRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub certification_job_id: Uuid,
    pub event_type: String,
    pub status: String,
    pub stage: String,
    pub stage_label: String,
    pub message: String,
    pub detail: Option<String>,
    pub progress: f64,
    pub stage_progress: Option<f64>,
    pub optimizer_run_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub payload: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct NewStrategyCertificationEvent {
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub certification_job_id: Uuid,
    pub event_type: String,
    pub status: String,
    pub stage: String,
    pub stage_label: String,
    pub message: String,
    pub detail: Option<String>,
    pub progress: f64,
    pub stage_progress: Option<f64>,
    pub optimizer_run_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub payload: Value,
}

pub struct StrategyCertificationEventRepository {
    pool: PgPool,
}

impl StrategyCertificationEventRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn append_if_changed(
        &self,
        event: NewStrategyCertificationEvent,
    ) -> Result<Option<StrategyCertificationEventRecord>, sqlx::Error> {
        let latest = self.latest_for_job(event.certification_job_id).await?;
        if latest
            .as_ref()
            .is_some_and(|record| event_matches(record, &event))
        {
            return Ok(None);
        }
        self.create(event).await.map(Some)
    }

    pub async fn list_for_job(
        &self,
        user_id: Uuid,
        certification_job_id: Uuid,
        limit: i64,
    ) -> Result<Vec<StrategyCertificationEventRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyCertificationEventRecord>(
            r#"
            SELECT id, user_id, script_id, certification_job_id, event_type,
                   status, stage, stage_label, message, detail, progress,
                   stage_progress, optimizer_run_id, compile_job_id, payload, created_at
            FROM strategy_certification_events
            WHERE user_id = $1 AND certification_job_id = $2
            ORDER BY created_at ASC
            LIMIT $3
            "#,
        )
        .bind(user_id)
        .bind(certification_job_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }

    async fn latest_for_job(
        &self,
        certification_job_id: Uuid,
    ) -> Result<Option<StrategyCertificationEventRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyCertificationEventRecord>(
            r#"
            SELECT id, user_id, script_id, certification_job_id, event_type,
                   status, stage, stage_label, message, detail, progress,
                   stage_progress, optimizer_run_id, compile_job_id, payload, created_at
            FROM strategy_certification_events
            WHERE certification_job_id = $1
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(certification_job_id)
        .fetch_optional(&self.pool)
        .await
    }

    async fn create(
        &self,
        event: NewStrategyCertificationEvent,
    ) -> Result<StrategyCertificationEventRecord, sqlx::Error> {
        sqlx::query_as::<_, StrategyCertificationEventRecord>(
            r#"
            INSERT INTO strategy_certification_events (
                id, user_id, script_id, certification_job_id, event_type,
                status, stage, stage_label, message, detail, progress,
                stage_progress, optimizer_run_id, compile_job_id, payload
            )
            VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, $9, $10, $11,
                $12, $13, $14, $15
            )
            RETURNING id, user_id, script_id, certification_job_id, event_type,
                      status, stage, stage_label, message, detail, progress,
                      stage_progress, optimizer_run_id, compile_job_id, payload, created_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(event.user_id)
        .bind(event.script_id)
        .bind(event.certification_job_id)
        .bind(event.event_type)
        .bind(event.status)
        .bind(event.stage)
        .bind(event.stage_label)
        .bind(event.message)
        .bind(event.detail)
        .bind(event.progress.clamp(0.0, 1.0))
        .bind(event.stage_progress.map(|value| value.clamp(0.0, 1.0)))
        .bind(event.optimizer_run_id)
        .bind(event.compile_job_id)
        .bind(event.payload)
        .fetch_one(&self.pool)
        .await
    }
}

fn event_matches(
    record: &StrategyCertificationEventRecord,
    event: &NewStrategyCertificationEvent,
) -> bool {
    record.event_type == event.event_type
        && record.status == event.status
        && record.stage == event.stage
        && record.stage_label == event.stage_label
        && record.message == event.message
        && record.detail == event.detail
        && normalized_progress(record.progress) == normalized_progress(event.progress)
        && record.stage_progress.map(normalized_progress)
            == event.stage_progress.map(normalized_progress)
        && record.optimizer_run_id == event.optimizer_run_id
        && record.compile_job_id == event.compile_job_id
        && record.payload == event.payload
}

fn normalized_progress(value: f64) -> i64 {
    (value.clamp(0.0, 1.0) * 10_000.0).round() as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalized_progress_rounds_small_noise() {
        assert_eq!(normalized_progress(0.420001), normalized_progress(0.42));
        assert_eq!(normalized_progress(1.2), normalized_progress(1.0));
    }
}
