use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerScheduleRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub name: String,
    pub enabled: bool,
    pub timezone: String,
    pub cadence: Value,
    pub request: Value,
    pub next_run_at: Option<DateTime<Utc>>,
    pub last_run_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct OptimizerScheduleRepository {
    pool: PgPool,
}

impl OptimizerScheduleRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_for_user(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<OptimizerScheduleRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerScheduleRecord>(
            r#"
            SELECT id, user_id, script_id, name, enabled, timezone, cadence, request,
                   next_run_at, last_run_at, last_error, created_at, updated_at
            FROM optimizer_schedules
            WHERE user_id = $1
            ORDER BY updated_at DESC, created_at DESC
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn get_owned(
        &self,
        user_id: Uuid,
        schedule_id: Uuid,
    ) -> Result<Option<OptimizerScheduleRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerScheduleRecord>(
            r#"
            SELECT id, user_id, script_id, name, enabled, timezone, cadence, request,
                   next_run_at, last_run_at, last_error, created_at, updated_at
            FROM optimizer_schedules
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(schedule_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn list_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
    ) -> Result<Vec<OptimizerScheduleRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerScheduleRecord>(
            r#"
            SELECT id, user_id, script_id, name, enabled, timezone, cadence, request,
                   next_run_at, last_run_at, last_error, created_at, updated_at
            FROM optimizer_schedules
            WHERE user_id = $1 AND script_id = $2
            ORDER BY updated_at DESC, created_at DESC
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn create(
        &self,
        user_id: Uuid,
        script_id: Uuid,
        name: &str,
        enabled: bool,
        timezone: &str,
        cadence: &Value,
        request: &Value,
        next_run_at: Option<DateTime<Utc>>,
    ) -> Result<OptimizerScheduleRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query_as::<_, OptimizerScheduleRecord>(
            r#"
            INSERT INTO optimizer_schedules (
                id, user_id, script_id, name, enabled, timezone, cadence, request,
                next_run_at, last_run_at, last_error, created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, NULL, $10, $10)
            RETURNING id, user_id, script_id, name, enabled, timezone, cadence, request,
                      next_run_at, last_run_at, last_error, created_at, updated_at
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(script_id)
        .bind(name)
        .bind(enabled)
        .bind(timezone)
        .bind(cadence)
        .bind(request)
        .bind(next_run_at)
        .bind(now)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn update(
        &self,
        user_id: Uuid,
        schedule_id: Uuid,
        script_id: Uuid,
        name: &str,
        enabled: bool,
        timezone: &str,
        cadence: &Value,
        request: &Value,
        next_run_at: Option<DateTime<Utc>>,
    ) -> Result<Option<OptimizerScheduleRecord>, sqlx::Error> {
        let now = Utc::now();
        sqlx::query_as::<_, OptimizerScheduleRecord>(
            r#"
            UPDATE optimizer_schedules
            SET script_id = $3,
                name = $4,
                enabled = $5,
                timezone = $6,
                cadence = $7,
                request = $8,
                next_run_at = $9,
                last_error = NULL,
                updated_at = $10
            WHERE user_id = $1 AND id = $2
            RETURNING id, user_id, script_id, name, enabled, timezone, cadence, request,
                      next_run_at, last_run_at, last_error, created_at, updated_at
            "#,
        )
        .bind(user_id)
        .bind(schedule_id)
        .bind(script_id)
        .bind(name)
        .bind(enabled)
        .bind(timezone)
        .bind(cadence)
        .bind(request)
        .bind(next_run_at)
        .bind(now)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn delete(&self, user_id: Uuid, schedule_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM optimizer_schedules
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(schedule_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    pub async fn list_due(
        &self,
        now: DateTime<Utc>,
        limit: i64,
    ) -> Result<Vec<OptimizerScheduleRecord>, sqlx::Error> {
        let limit = limit.max(1).min(128);
        sqlx::query_as::<_, OptimizerScheduleRecord>(
            r#"
            SELECT id, user_id, script_id, name, enabled, timezone, cadence, request,
                   next_run_at, last_run_at, last_error, created_at, updated_at
            FROM optimizer_schedules
            WHERE enabled = TRUE
              AND next_run_at IS NOT NULL
              AND next_run_at <= $1
            ORDER BY next_run_at ASC, updated_at ASC
            LIMIT $2
            "#,
        )
        .bind(now)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn mark_triggered(
        &self,
        schedule_id: Uuid,
        expected_next_run_at: Option<DateTime<Utc>>,
        last_run_at: DateTime<Utc>,
        next_run_at: Option<DateTime<Utc>>,
    ) -> Result<bool, sqlx::Error> {
        let now = Utc::now();
        let result = sqlx::query(
            r#"
            UPDATE optimizer_schedules
            SET last_run_at = $3,
                next_run_at = $4,
                last_error = NULL,
                updated_at = $5
            WHERE id = $1
              AND next_run_at IS NOT DISTINCT FROM $2
            "#,
        )
        .bind(schedule_id)
        .bind(expected_next_run_at)
        .bind(last_run_at)
        .bind(next_run_at)
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    pub async fn mark_failed(
        &self,
        schedule_id: Uuid,
        expected_next_run_at: Option<DateTime<Utc>>,
        next_run_at: Option<DateTime<Utc>>,
        message: &str,
    ) -> Result<bool, sqlx::Error> {
        let now = Utc::now();
        let result = sqlx::query(
            r#"
            UPDATE optimizer_schedules
            SET next_run_at = $3,
                last_error = $4,
                updated_at = $5
            WHERE id = $1
              AND next_run_at IS NOT DISTINCT FROM $2
            "#,
        )
        .bind(schedule_id)
        .bind(expected_next_run_at)
        .bind(next_run_at)
        .bind(message)
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }
}
