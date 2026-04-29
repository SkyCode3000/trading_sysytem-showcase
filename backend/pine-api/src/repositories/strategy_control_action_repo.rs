use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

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
}
