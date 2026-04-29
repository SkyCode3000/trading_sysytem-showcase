//! Optimizer health automation policy persistence.

use chrono::{DateTime, Utc};
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerHealthPolicyRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub schedule_id: Uuid,
    pub bot_id: Option<Uuid>,
    pub enabled: bool,
    pub action_mode: String,
    pub start_threshold: f64,
    pub stop_threshold: f64,
    pub max_degradation: f64,
    pub cooldown_minutes: i32,
    pub close_position_on_disable: bool,
    pub pre_start_verification: bool,
    pub min_verification_score_ratio: f64,
    pub min_verification_trades: i32,
    pub min_regime_score: f64,
    pub last_action: Option<String>,
    pub last_action_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct UpsertOptimizerHealthPolicy {
    pub user_id: Uuid,
    pub schedule_id: Uuid,
    pub bot_id: Option<Uuid>,
    pub enabled: bool,
    pub action_mode: String,
    pub start_threshold: f64,
    pub stop_threshold: f64,
    pub max_degradation: f64,
    pub cooldown_minutes: i32,
    pub close_position_on_disable: bool,
    pub pre_start_verification: bool,
    pub min_verification_score_ratio: f64,
    pub min_verification_trades: i32,
    pub min_regime_score: f64,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerHealthPolicyActionRecord {
    pub id: Uuid,
    pub policy_id: Uuid,
    pub snapshot_id: Option<Uuid>,
    pub user_id: Uuid,
    pub schedule_id: Option<Uuid>,
    pub bot_id: Option<Uuid>,
    pub action_mode: String,
    pub action: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct NewOptimizerHealthPolicyAction {
    pub policy_id: Uuid,
    pub snapshot_id: Option<Uuid>,
    pub user_id: Uuid,
    pub schedule_id: Option<Uuid>,
    pub bot_id: Option<Uuid>,
    pub action_mode: String,
    pub action: String,
    pub applied: bool,
    pub reason: String,
    pub error: Option<String>,
}

pub struct OptimizerHealthPolicyRepository {
    pool: PgPool,
}

impl OptimizerHealthPolicyRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_for_user(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<OptimizerHealthPolicyRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerHealthPolicyRecord>(
            r#"
            SELECT id, user_id, schedule_id, bot_id, enabled, action_mode,
                   start_threshold, stop_threshold, max_degradation, cooldown_minutes,
                   close_position_on_disable, pre_start_verification, min_verification_score_ratio,
                   min_verification_trades, min_regime_score, last_action, last_action_at, last_error,
                   created_at, updated_at
            FROM optimizer_health_policies
            WHERE user_id = $1
            ORDER BY updated_at DESC
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn get_for_schedule(
        &self,
        user_id: Uuid,
        schedule_id: Uuid,
    ) -> Result<Option<OptimizerHealthPolicyRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerHealthPolicyRecord>(
            r#"
            SELECT id, user_id, schedule_id, bot_id, enabled, action_mode,
                   start_threshold, stop_threshold, max_degradation, cooldown_minutes,
                   close_position_on_disable, pre_start_verification, min_verification_score_ratio,
                   min_verification_trades, min_regime_score, last_action, last_action_at, last_error,
                   created_at, updated_at
            FROM optimizer_health_policies
            WHERE user_id = $1 AND schedule_id = $2
            "#,
        )
        .bind(user_id)
        .bind(schedule_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn get_owned(
        &self,
        user_id: Uuid,
        policy_id: Uuid,
    ) -> Result<Option<OptimizerHealthPolicyRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerHealthPolicyRecord>(
            r#"
            SELECT id, user_id, schedule_id, bot_id, enabled, action_mode,
                   start_threshold, stop_threshold, max_degradation, cooldown_minutes,
                   close_position_on_disable, pre_start_verification, min_verification_score_ratio,
                   min_verification_trades, min_regime_score, last_action, last_action_at, last_error,
                   created_at, updated_at
            FROM optimizer_health_policies
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(policy_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn upsert(
        &self,
        policy: UpsertOptimizerHealthPolicy,
    ) -> Result<OptimizerHealthPolicyRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query_as::<_, OptimizerHealthPolicyRecord>(
            r#"
            INSERT INTO optimizer_health_policies (
                id, user_id, schedule_id, bot_id, enabled, action_mode,
                start_threshold, stop_threshold, max_degradation, cooldown_minutes,
                close_position_on_disable, pre_start_verification, min_verification_score_ratio,
                min_verification_trades, min_regime_score, created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $16)
            ON CONFLICT (user_id, schedule_id)
            DO UPDATE SET
                bot_id = EXCLUDED.bot_id,
                enabled = EXCLUDED.enabled,
                action_mode = EXCLUDED.action_mode,
                start_threshold = EXCLUDED.start_threshold,
                stop_threshold = EXCLUDED.stop_threshold,
                max_degradation = EXCLUDED.max_degradation,
                cooldown_minutes = EXCLUDED.cooldown_minutes,
                close_position_on_disable = EXCLUDED.close_position_on_disable,
                pre_start_verification = EXCLUDED.pre_start_verification,
                min_verification_score_ratio = EXCLUDED.min_verification_score_ratio,
                min_verification_trades = EXCLUDED.min_verification_trades,
                min_regime_score = EXCLUDED.min_regime_score,
                last_error = NULL,
                updated_at = EXCLUDED.updated_at
            RETURNING id, user_id, schedule_id, bot_id, enabled, action_mode,
                      start_threshold, stop_threshold, max_degradation, cooldown_minutes,
                      close_position_on_disable, pre_start_verification, min_verification_score_ratio,
                      min_verification_trades, min_regime_score, last_action, last_action_at, last_error,
                      created_at, updated_at
            "#,
        )
        .bind(id)
        .bind(policy.user_id)
        .bind(policy.schedule_id)
        .bind(policy.bot_id)
        .bind(policy.enabled)
        .bind(policy.action_mode)
        .bind(policy.start_threshold)
        .bind(policy.stop_threshold)
        .bind(policy.max_degradation)
        .bind(policy.cooldown_minutes)
        .bind(policy.close_position_on_disable)
        .bind(policy.pre_start_verification)
        .bind(policy.min_verification_score_ratio)
        .bind(policy.min_verification_trades)
        .bind(policy.min_regime_score)
        .bind(now)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn record_action(
        &self,
        action: NewOptimizerHealthPolicyAction,
    ) -> Result<OptimizerHealthPolicyActionRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        let record = sqlx::query_as::<_, OptimizerHealthPolicyActionRecord>(
            r#"
            INSERT INTO optimizer_health_policy_actions (
                id, policy_id, snapshot_id, user_id, schedule_id, bot_id,
                action_mode, action, applied, reason, error, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            RETURNING id, policy_id, snapshot_id, user_id, schedule_id, bot_id,
                      action_mode, action, applied, reason, error, created_at
            "#,
        )
        .bind(id)
        .bind(action.policy_id)
        .bind(action.snapshot_id)
        .bind(action.user_id)
        .bind(action.schedule_id)
        .bind(action.bot_id)
        .bind(action.action_mode)
        .bind(action.action)
        .bind(action.applied)
        .bind(action.reason)
        .bind(action.error)
        .bind(now)
        .fetch_one(&self.pool)
        .await?;

        let _ = sqlx::query(
            r#"
            UPDATE optimizer_health_policies
            SET last_action = $2,
                last_action_at = $3,
                last_error = $4,
                updated_at = $3
            WHERE id = $1
            "#,
        )
        .bind(action.policy_id)
        .bind(&record.action)
        .bind(record.created_at)
        .bind(record.error.as_deref())
        .execute(&self.pool)
        .await?;

        Ok(record)
    }

    pub async fn list_recent_actions(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<OptimizerHealthPolicyActionRecord>, sqlx::Error> {
        let limit = limit.max(1).min(200);
        sqlx::query_as::<_, OptimizerHealthPolicyActionRecord>(
            r#"
            SELECT id, policy_id, snapshot_id, user_id, schedule_id, bot_id,
                   action_mode, action, applied, reason, error, created_at
            FROM optimizer_health_policy_actions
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

    pub async fn list_recent_actions_for_policy(
        &self,
        user_id: Uuid,
        policy_id: Uuid,
        limit: i64,
    ) -> Result<Vec<OptimizerHealthPolicyActionRecord>, sqlx::Error> {
        let limit = limit.max(1).min(100);
        sqlx::query_as::<_, OptimizerHealthPolicyActionRecord>(
            r#"
            SELECT id, policy_id, snapshot_id, user_id, schedule_id, bot_id,
                   action_mode, action, applied, reason, error, created_at
            FROM optimizer_health_policy_actions
            WHERE user_id = $1 AND policy_id = $2
            ORDER BY created_at DESC
            LIMIT $3
            "#,
        )
        .bind(user_id)
        .bind(policy_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }
}
