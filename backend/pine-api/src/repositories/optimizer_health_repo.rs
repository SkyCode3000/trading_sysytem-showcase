//! Optimizer health snapshot persistence.

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerHealthSnapshotRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub run_id: Option<Uuid>,
    pub schedule_id: Option<Uuid>,
    pub strategy_key: String,
    pub scope_key: String,
    pub script_id: Option<String>,
    pub name: Option<String>,
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: i32,
    pub health_score: f64,
    pub raw_health_state: String,
    pub monitor_state: String,
    pub previous_monitor_state: Option<String>,
    pub state_changed: bool,
    pub transition_reason: Option<String>,
    pub short_health: Option<f64>,
    pub mid_health: Option<f64>,
    pub long_health: Option<f64>,
    pub weighted_window_score: Option<f64>,
    pub stability_ratio: Option<f64>,
    pub degradation_penalty: f64,
    pub fragility_penalty: f64,
    pub confidence_score: f64,
    pub performance_score: f64,
    pub stability_score: f64,
    pub execution_score: Option<f64>,
    pub regime_score: Option<f64>,
    pub regime_label: Option<String>,
    pub regime_confidence: Option<f64>,
    pub best_result: Option<Value>,
    pub health: Value,
    pub adaptive_diagnostics: Option<Value>,
    pub request_summary: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct NewOptimizerHealthSnapshot {
    pub user_id: Uuid,
    pub run_id: Option<Uuid>,
    pub schedule_id: Option<Uuid>,
    pub strategy_key: String,
    pub scope_key: String,
    pub script_id: Option<String>,
    pub name: Option<String>,
    pub symbols: Vec<String>,
    pub timeframes: Vec<String>,
    pub execution_mode: String,
    pub sort_by: String,
    pub top_k: i32,
    pub health_score: f64,
    pub raw_health_state: String,
    pub monitor_state: String,
    pub previous_monitor_state: Option<String>,
    pub state_changed: bool,
    pub transition_reason: Option<String>,
    pub short_health: Option<f64>,
    pub mid_health: Option<f64>,
    pub long_health: Option<f64>,
    pub weighted_window_score: Option<f64>,
    pub stability_ratio: Option<f64>,
    pub degradation_penalty: f64,
    pub fragility_penalty: f64,
    pub confidence_score: f64,
    pub performance_score: f64,
    pub stability_score: f64,
    pub execution_score: Option<f64>,
    pub regime_score: Option<f64>,
    pub regime_label: Option<String>,
    pub regime_confidence: Option<f64>,
    pub best_result: Option<Value>,
    pub health: Value,
    pub adaptive_diagnostics: Option<Value>,
    pub request_summary: Value,
}

pub struct OptimizerHealthRepository {
    pool: PgPool,
}

impl OptimizerHealthRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn latest_for_scope(
        &self,
        user_id: Uuid,
        scope_key: &str,
    ) -> Result<Option<OptimizerHealthSnapshotRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerHealthSnapshotRecord>(
            r#"
            SELECT id, user_id, run_id, schedule_id, strategy_key, scope_key, script_id, name,
                   symbols, timeframes, execution_mode, sort_by, top_k,
                   health_score, raw_health_state, monitor_state, previous_monitor_state,
                   state_changed, transition_reason, short_health, mid_health, long_health,
                   weighted_window_score, stability_ratio, degradation_penalty, fragility_penalty,
                   confidence_score, performance_score, stability_score, execution_score,
                   regime_score, regime_label, regime_confidence,
                   best_result, health, adaptive_diagnostics, request_summary, created_at
            FROM optimizer_health_snapshots
            WHERE user_id = $1 AND scope_key = $2
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(scope_key)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn latest_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
    ) -> Result<Option<OptimizerHealthSnapshotRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerHealthSnapshotRecord>(
            r#"
            SELECT id, user_id, run_id, schedule_id, strategy_key, scope_key, script_id, name,
                   symbols, timeframes, execution_mode, sort_by, top_k,
                   health_score, raw_health_state, monitor_state, previous_monitor_state,
                   state_changed, transition_reason, short_health, mid_health, long_health,
                   weighted_window_score, stability_ratio, degradation_penalty, fragility_penalty,
                   confidence_score, performance_score, stability_score, execution_score,
                   regime_score, regime_label, regime_confidence,
                   best_result, health, adaptive_diagnostics, request_summary, created_at
            FROM optimizer_health_snapshots
            WHERE user_id = $1 AND script_id = $2
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(script_id.to_string())
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn latest_for_schedule(
        &self,
        user_id: Uuid,
        schedule_id: Uuid,
    ) -> Result<Option<OptimizerHealthSnapshotRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerHealthSnapshotRecord>(
            r#"
            SELECT id, user_id, run_id, schedule_id, strategy_key, scope_key, script_id, name,
                   symbols, timeframes, execution_mode, sort_by, top_k,
                   health_score, raw_health_state, monitor_state, previous_monitor_state,
                   state_changed, transition_reason, short_health, mid_health, long_health,
                   weighted_window_score, stability_ratio, degradation_penalty, fragility_penalty,
                   confidence_score, performance_score, stability_score, execution_score,
                   regime_score, regime_label, regime_confidence,
                   best_result, health, adaptive_diagnostics, request_summary, created_at
            FROM optimizer_health_snapshots
            WHERE user_id = $1 AND schedule_id = $2
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(schedule_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn insert(
        &self,
        snapshot: NewOptimizerHealthSnapshot,
    ) -> Result<OptimizerHealthSnapshotRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        sqlx::query_as::<_, OptimizerHealthSnapshotRecord>(
            r#"
            INSERT INTO optimizer_health_snapshots
                (
                    id, user_id, run_id, schedule_id, strategy_key, scope_key, script_id, name,
                    symbols, timeframes, execution_mode, sort_by, top_k,
                    health_score, raw_health_state, monitor_state, previous_monitor_state,
                    state_changed, transition_reason, short_health, mid_health, long_health,
                    weighted_window_score, stability_ratio, degradation_penalty, fragility_penalty,
                    confidence_score, performance_score, stability_score, execution_score,
                    regime_score, regime_label, regime_confidence,
                    best_result, health, adaptive_diagnostics, request_summary
                )
            VALUES
                (
                    $1, $2, $3, $4, $5, $6, $7, $8,
                    $9, $10, $11, $12, $13,
                    $14, $15, $16, $17,
                    $18, $19, $20, $21, $22,
                    $23, $24, $25, $26,
                    $27, $28, $29, $30,
                    $31, $32, $33,
                    $34, $35, $36, $37
                )
            RETURNING id, user_id, run_id, schedule_id, strategy_key, scope_key, script_id, name,
                      symbols, timeframes, execution_mode, sort_by, top_k,
                      health_score, raw_health_state, monitor_state, previous_monitor_state,
                      state_changed, transition_reason, short_health, mid_health, long_health,
                      weighted_window_score, stability_ratio, degradation_penalty, fragility_penalty,
                      confidence_score, performance_score, stability_score, execution_score,
                      regime_score, regime_label, regime_confidence,
                      best_result, health, adaptive_diagnostics, request_summary, created_at
            "#,
        )
        .bind(id)
        .bind(snapshot.user_id)
        .bind(snapshot.run_id)
        .bind(snapshot.schedule_id)
        .bind(snapshot.strategy_key)
        .bind(snapshot.scope_key)
        .bind(snapshot.script_id)
        .bind(snapshot.name)
        .bind(snapshot.symbols)
        .bind(snapshot.timeframes)
        .bind(snapshot.execution_mode)
        .bind(snapshot.sort_by)
        .bind(snapshot.top_k)
        .bind(snapshot.health_score)
        .bind(snapshot.raw_health_state)
        .bind(snapshot.monitor_state)
        .bind(snapshot.previous_monitor_state)
        .bind(snapshot.state_changed)
        .bind(snapshot.transition_reason)
        .bind(snapshot.short_health)
        .bind(snapshot.mid_health)
        .bind(snapshot.long_health)
        .bind(snapshot.weighted_window_score)
        .bind(snapshot.stability_ratio)
        .bind(snapshot.degradation_penalty)
        .bind(snapshot.fragility_penalty)
        .bind(snapshot.confidence_score)
        .bind(snapshot.performance_score)
        .bind(snapshot.stability_score)
        .bind(snapshot.execution_score)
        .bind(snapshot.regime_score)
        .bind(snapshot.regime_label)
        .bind(snapshot.regime_confidence)
        .bind(snapshot.best_result)
        .bind(snapshot.health)
        .bind(snapshot.adaptive_diagnostics)
        .bind(snapshot.request_summary)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn list_latest(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<OptimizerHealthSnapshotRecord>, sqlx::Error> {
        let limit = limit.max(1).min(200);
        sqlx::query_as::<_, OptimizerHealthSnapshotRecord>(
            r#"
            SELECT id, user_id, run_id, schedule_id, strategy_key, scope_key, script_id, name,
                   symbols, timeframes, execution_mode, sort_by, top_k,
                   health_score, raw_health_state, monitor_state, previous_monitor_state,
                   state_changed, transition_reason, short_health, mid_health, long_health,
                   weighted_window_score, stability_ratio, degradation_penalty, fragility_penalty,
                   confidence_score, performance_score, stability_score, execution_score,
                   regime_score, regime_label, regime_confidence,
                   best_result, health, adaptive_diagnostics, request_summary, created_at
            FROM optimizer_health_snapshots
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
}
