use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct StrategyControlCandidateRecord {
    pub user_id: Uuid,
    pub script_id: Uuid,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct StrategyControlActionRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub action: String,
    pub requested_action: String,
    pub outcome: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
    pub decision_state: String,
    pub decision_action: String,
    pub bot_id: Option<Uuid>,
    pub optimizer_run_id: Option<Uuid>,
    pub schedule_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub metadata: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct NewStrategyControlAction {
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub action: String,
    pub requested_action: String,
    pub outcome: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
    pub decision_state: String,
    pub decision_action: String,
    pub bot_id: Option<Uuid>,
    pub optimizer_run_id: Option<Uuid>,
    pub schedule_id: Option<Uuid>,
    pub compile_job_id: Option<String>,
    pub metadata: Value,
}

pub struct StrategyControlActionRepository {
    pool: PgPool,
}

impl StrategyControlActionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn record(
        &self,
        action: NewStrategyControlAction,
    ) -> Result<StrategyControlActionRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query_as::<_, StrategyControlActionRecord>(
            r#"
            INSERT INTO strategy_control_actions (
                id, user_id, script_id, action, requested_action, outcome, applied,
                reason, error, decision_state, decision_action, bot_id, optimizer_run_id,
                schedule_id, compile_job_id, metadata, created_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7,
                $8, $9, $10, $11, $12, $13,
                $14, $15, $16, $17
            )
            RETURNING id, user_id, script_id, action, requested_action, outcome, applied,
                      reason, error, decision_state, decision_action, bot_id, optimizer_run_id,
                      schedule_id, compile_job_id, metadata, created_at
            "#,
        )
        .bind(id)
        .bind(action.user_id)
        .bind(action.script_id)
        .bind(action.action)
        .bind(action.requested_action)
        .bind(action.outcome)
        .bind(action.applied)
        .bind(action.reason)
        .bind(action.error)
        .bind(action.decision_state)
        .bind(action.decision_action)
        .bind(action.bot_id)
        .bind(action.optimizer_run_id)
        .bind(action.schedule_id)
        .bind(action.compile_job_id)
        .bind(action.metadata)
        .bind(now)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn list_recent_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
        limit: i64,
    ) -> Result<Vec<StrategyControlActionRecord>, sqlx::Error> {
        let limit = limit.max(1).min(50);
        sqlx::query_as::<_, StrategyControlActionRecord>(
            r#"
            SELECT id, user_id, script_id, action, requested_action, outcome, applied,
                   reason, error, decision_state, decision_action, bot_id, optimizer_run_id,
                   schedule_id, compile_job_id, metadata, created_at
            FROM strategy_control_actions
            WHERE user_id = $1 AND script_id = $2
            ORDER BY created_at DESC
            LIMIT $3
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn list_recent_for_user(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<StrategyControlActionRecord>, sqlx::Error> {
        let limit = limit.max(1).min(200);
        sqlx::query_as::<_, StrategyControlActionRecord>(
            r#"
            SELECT id, user_id, script_id, action, requested_action, outcome, applied,
                   reason, error, decision_state, decision_action, bot_id, optimizer_run_id,
                   schedule_id, compile_job_id, metadata, created_at
            FROM strategy_control_actions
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

    pub async fn list_autopilot_candidates(
        &self,
        user_id: Option<Uuid>,
        limit: i64,
    ) -> Result<Vec<StrategyControlCandidateRecord>, sqlx::Error> {
        let limit = limit.max(1).min(500);
        sqlx::query_as::<_, StrategyControlCandidateRecord>(
            r#"
            SELECT DISTINCT user_id, script_id
            FROM (
                SELECT user_id, script_id
                FROM optimizer_schedules
                UNION ALL
                SELECT owner_id AS user_id, script_id
                FROM bots
                WHERE script_id IS NOT NULL
                UNION ALL
                SELECT user_id, script_id::uuid AS script_id
                FROM optimizer_health_snapshots
                WHERE script_id IS NOT NULL
                  AND script_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            ) candidates
            WHERE ($1::uuid IS NULL OR user_id = $1)
            ORDER BY user_id, script_id
            LIMIT $2
            "#,
        )
        .bind(user_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn has_recent_dry_run(
        &self,
        user_id: Uuid,
        script_id: Uuid,
        decision_state: &str,
        decision_action: &str,
        since: DateTime<Utc>,
    ) -> Result<bool, sqlx::Error> {
        sqlx::query_scalar::<_, bool>(
            r#"
            SELECT EXISTS (
                SELECT 1
                FROM strategy_control_actions
                WHERE user_id = $1
                  AND script_id = $2
                  AND outcome = 'dry_run'
                  AND decision_state = $3
                  AND decision_action = $4
                  AND created_at >= $5
            )
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .bind(decision_state)
        .bind(decision_action)
        .bind(since)
        .fetch_one(&self.pool)
        .await
    }
}
