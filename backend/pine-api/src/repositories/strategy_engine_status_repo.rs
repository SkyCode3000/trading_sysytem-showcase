use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use sqlx::Row;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct StrategyEngineStatusUpsertRequest {
    pub strategy_id: Uuid,
    pub last_job_id: Option<String>,
    pub last_version: Option<i32>,
    pub last_status: String,
    pub last_stage: Option<String>,
    pub last_message: Option<String>,
    pub last_error: Option<String>,
    pub last_ir_id: Option<String>,
    pub last_ir_hash: Option<String>,
    pub last_started_at: Option<DateTime<Utc>>,
    pub last_finished_at: Option<DateTime<Utc>>,
    pub last_status_updated_at: DateTime<Utc>,
    pub last_success_at: Option<DateTime<Utc>>,
    pub last_failure_at: Option<DateTime<Utc>>,
    pub last_failure_stage: Option<String>,
    pub last_failure_error: Option<String>,
    pub failure_count_delta: i64,
    pub engine_debug_required: bool,
}

pub struct StrategyEngineStatusRepository {
    pool: PgPool,
}

#[derive(Debug, Clone)]
pub struct RestartCompileCandidate {
    pub strategy_id: Uuid,
    pub owner_id: Uuid,
}

#[derive(Debug, Clone)]
pub struct StrategyEngineDebugDimensionsUpsertRequest {
    pub strategy_id: Uuid,
    pub tv_parity_status: Option<String>,
    pub tv_parity_summary: Option<String>,
    pub tv_parity_message: Option<String>,
    pub tv_parity_target: Option<String>,
    pub tv_parity_checked_at: Option<DateTime<Utc>>,
    pub tv_parity_metrics: Option<Value>,
    pub cpu_gpu_parity_status: Option<String>,
    pub cpu_gpu_parity_summary: Option<String>,
    pub cpu_gpu_parity_message: Option<String>,
    pub cpu_gpu_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_parity_metrics: Option<Value>,
    pub cpu_gpu_exact_parity_status: Option<String>,
    pub cpu_gpu_exact_parity_summary: Option<String>,
    pub cpu_gpu_exact_parity_message: Option<String>,
    pub cpu_gpu_exact_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_exact_parity_metrics: Option<Value>,
    pub cpu_gpu_fast_parity_status: Option<String>,
    pub cpu_gpu_fast_parity_summary: Option<String>,
    pub cpu_gpu_fast_parity_message: Option<String>,
    pub cpu_gpu_fast_parity_checked_at: Option<DateTime<Utc>>,
    pub cpu_gpu_fast_parity_metrics: Option<Value>,
    pub performance_status: Option<String>,
    pub performance_summary: Option<String>,
    pub performance_message: Option<String>,
    pub performance_target: Option<String>,
    pub performance_checked_at: Option<DateTime<Utc>>,
    pub cpu_runtime_ms: Option<f64>,
    pub gpu_exact_runtime_ms: Option<f64>,
    pub gpu_fast_runtime_ms: Option<f64>,
    pub engine_debug_required: bool,
}

#[derive(Debug, Clone)]
pub struct StrategyEngineDebugArtifactsUpsertRequest {
    pub strategy_id: Uuid,
    pub last_tv_run_session_id: Option<String>,
    pub last_tv_run_report_path: Option<String>,
    pub last_tv_run_local_report_path: Option<String>,
    pub last_tv_run_bars_path: Option<String>,
    pub last_tv_run_logs_path: Option<String>,
    pub last_tv_run_trades_path: Option<String>,
    pub last_tv_run_golden_screenshot_path: Option<String>,
    pub last_tv_run_local_screenshot_path: Option<String>,
}

impl StrategyEngineStatusRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn upsert_compile_status(
        &self,
        req: StrategyEngineStatusUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO strategy_engine_status (
                strategy_id,
                last_job_id,
                last_version,
                last_status,
                last_stage,
                last_message,
                last_error,
                last_ir_id,
                last_ir_hash,
                last_started_at,
                last_finished_at,
                last_status_updated_at,
                last_success_at,
                last_failure_at,
                last_failure_stage,
                last_failure_error,
                failure_count,
                engine_debug_required,
                created_at,
                updated_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                $11, $12, $13, $14, $15, $16, $17, $18, now(), now()
            )
            ON CONFLICT (strategy_id) DO UPDATE SET
                last_job_id = EXCLUDED.last_job_id,
                last_version = EXCLUDED.last_version,
                last_status = EXCLUDED.last_status,
                last_stage = EXCLUDED.last_stage,
                last_message = EXCLUDED.last_message,
                last_error = EXCLUDED.last_error,
                last_ir_id = EXCLUDED.last_ir_id,
                last_ir_hash = EXCLUDED.last_ir_hash,
                last_started_at = EXCLUDED.last_started_at,
                last_finished_at = EXCLUDED.last_finished_at,
                last_status_updated_at = EXCLUDED.last_status_updated_at,
                last_success_at = COALESCE(EXCLUDED.last_success_at, strategy_engine_status.last_success_at),
                last_failure_at = COALESCE(EXCLUDED.last_failure_at, strategy_engine_status.last_failure_at),
                last_failure_stage = COALESCE(EXCLUDED.last_failure_stage, strategy_engine_status.last_failure_stage),
                last_failure_error = COALESCE(EXCLUDED.last_failure_error, strategy_engine_status.last_failure_error),
                failure_count = strategy_engine_status.failure_count + $17,
                engine_debug_required = CASE
                    WHEN EXCLUDED.last_status IN ('completed', 'failed') THEN EXCLUDED.engine_debug_required
                    ELSE strategy_engine_status.engine_debug_required
                END,
                updated_at = now()
            "#,
        )
        .bind(req.strategy_id)
        .bind(req.last_job_id)
        .bind(req.last_version)
        .bind(req.last_status)
        .bind(req.last_stage)
        .bind(req.last_message)
        .bind(req.last_error)
        .bind(req.last_ir_id)
        .bind(req.last_ir_hash)
        .bind(req.last_started_at)
        .bind(req.last_finished_at)
        .bind(req.last_status_updated_at)
        .bind(req.last_success_at)
        .bind(req.last_failure_at)
        .bind(req.last_failure_stage)
        .bind(req.last_failure_error)
        .bind(req.failure_count_delta)
        .bind(req.engine_debug_required)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn mark_pending_verification(
        &self,
        strategy_id: Uuid,
        version: i32,
        message: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO strategy_engine_status (
                strategy_id,
                last_job_id,
                last_version,
                last_status,
                last_stage,
                last_message,
                last_error,
                last_ir_id,
                last_ir_hash,
                last_started_at,
                last_finished_at,
                last_status_updated_at,
                engine_debug_required,
                created_at,
                updated_at
            )
            VALUES (
                $1,
                NULL,
                $2,
                'pending',
                'pending_verification',
                $3,
                NULL,
                NULL,
                NULL,
                NULL,
                NULL,
                now(),
                FALSE,
                now(),
                now()
            )
            ON CONFLICT (strategy_id) DO UPDATE SET
                last_job_id = NULL,
                last_version = EXCLUDED.last_version,
                last_status = EXCLUDED.last_status,
                last_stage = EXCLUDED.last_stage,
                last_message = EXCLUDED.last_message,
                last_error = NULL,
                last_ir_id = NULL,
                last_ir_hash = NULL,
                last_started_at = NULL,
                last_finished_at = NULL,
                last_status_updated_at = now(),
                tv_parity_status = NULL,
                tv_parity_summary = NULL,
                tv_parity_message = NULL,
                tv_parity_target = NULL,
                tv_parity_checked_at = NULL,
                tv_parity_metrics = NULL,
                cpu_gpu_parity_status = NULL,
                cpu_gpu_parity_summary = NULL,
                cpu_gpu_parity_message = NULL,
                cpu_gpu_parity_checked_at = NULL,
                cpu_gpu_parity_metrics = NULL,
                cpu_gpu_exact_parity_status = NULL,
                cpu_gpu_exact_parity_summary = NULL,
                cpu_gpu_exact_parity_message = NULL,
                cpu_gpu_exact_parity_checked_at = NULL,
                cpu_gpu_exact_parity_metrics = NULL,
                cpu_gpu_fast_parity_status = NULL,
                cpu_gpu_fast_parity_summary = NULL,
                cpu_gpu_fast_parity_message = NULL,
                cpu_gpu_fast_parity_checked_at = NULL,
                cpu_gpu_fast_parity_metrics = NULL,
                performance_status = NULL,
                performance_summary = NULL,
                performance_message = NULL,
                performance_target = NULL,
                performance_checked_at = NULL,
                cpu_runtime_ms = NULL,
                gpu_exact_runtime_ms = NULL,
                gpu_fast_runtime_ms = NULL,
                last_tv_run_session_id = NULL,
                last_tv_run_report_path = NULL,
                last_tv_run_local_report_path = NULL,
                last_tv_run_bars_path = NULL,
                last_tv_run_logs_path = NULL,
                last_tv_run_trades_path = NULL,
                last_tv_run_golden_screenshot_path = NULL,
                last_tv_run_local_screenshot_path = NULL,
                engine_debug_required = FALSE,
                updated_at = now()
            "#,
        )
        .bind(strategy_id)
        .bind(version)
        .bind(message)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn upsert_debug_artifacts(
        &self,
        req: StrategyEngineDebugArtifactsUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO strategy_engine_status (
                strategy_id,
                last_status,
                last_status_updated_at,
                engine_debug_required,
                last_tv_run_session_id,
                last_tv_run_report_path,
                last_tv_run_local_report_path,
                last_tv_run_bars_path,
                last_tv_run_logs_path,
                last_tv_run_trades_path,
                last_tv_run_golden_screenshot_path,
                last_tv_run_local_screenshot_path,
                created_at,
                updated_at
            )
            VALUES (
                $1,
                'not_started',
                now(),
                FALSE,
                $2,
                $3,
                $4,
                $5,
                $6,
                $7,
                $8,
                $9,
                now(),
                now()
            )
            ON CONFLICT (strategy_id) DO UPDATE SET
                last_tv_run_session_id = EXCLUDED.last_tv_run_session_id,
                last_tv_run_report_path = EXCLUDED.last_tv_run_report_path,
                last_tv_run_local_report_path = EXCLUDED.last_tv_run_local_report_path,
                last_tv_run_bars_path = EXCLUDED.last_tv_run_bars_path,
                last_tv_run_logs_path = EXCLUDED.last_tv_run_logs_path,
                last_tv_run_trades_path = EXCLUDED.last_tv_run_trades_path,
                last_tv_run_golden_screenshot_path = EXCLUDED.last_tv_run_golden_screenshot_path,
                last_tv_run_local_screenshot_path = EXCLUDED.last_tv_run_local_screenshot_path,
                updated_at = now()
            "#,
        )
        .bind(req.strategy_id)
        .bind(req.last_tv_run_session_id)
        .bind(req.last_tv_run_report_path)
        .bind(req.last_tv_run_local_report_path)
        .bind(req.last_tv_run_bars_path)
        .bind(req.last_tv_run_logs_path)
        .bind(req.last_tv_run_trades_path)
        .bind(req.last_tv_run_golden_screenshot_path)
        .bind(req.last_tv_run_local_screenshot_path)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn upsert_debug_dimensions(
        &self,
        req: StrategyEngineDebugDimensionsUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO strategy_engine_status (
                strategy_id,
                last_status,
                last_status_updated_at,
                engine_debug_required,
                tv_parity_status,
                tv_parity_summary,
                tv_parity_message,
                tv_parity_target,
                tv_parity_checked_at,
                tv_parity_metrics,
                cpu_gpu_parity_status,
                cpu_gpu_parity_summary,
                cpu_gpu_parity_message,
                cpu_gpu_parity_checked_at,
                cpu_gpu_parity_metrics,
                cpu_gpu_exact_parity_status,
                cpu_gpu_exact_parity_summary,
                cpu_gpu_exact_parity_message,
                cpu_gpu_exact_parity_checked_at,
                cpu_gpu_exact_parity_metrics,
                cpu_gpu_fast_parity_status,
                cpu_gpu_fast_parity_summary,
                cpu_gpu_fast_parity_message,
                cpu_gpu_fast_parity_checked_at,
                cpu_gpu_fast_parity_metrics,
                performance_status,
                performance_summary,
                performance_message,
                performance_target,
                performance_checked_at,
                cpu_runtime_ms,
                gpu_exact_runtime_ms,
                gpu_fast_runtime_ms,
                created_at,
                updated_at
            )
            VALUES (
                $1,
                'not_started',
                now(),
                $2,
                $3,
                $4,
                $5,
                $6,
                $7,
                $8,
                $9,
                $10,
                $11,
                $12,
                $13,
                $14,
                $15,
                $16,
                $17,
                $18,
                $19,
                $20,
                $21,
                $22,
                $23,
                $24,
                $25,
                $26,
                $27,
                $28,
                $29,
                $30,
                $31,
                now(),
                now()
            )
            ON CONFLICT (strategy_id) DO UPDATE SET
                tv_parity_status = EXCLUDED.tv_parity_status,
                tv_parity_summary = EXCLUDED.tv_parity_summary,
                tv_parity_message = EXCLUDED.tv_parity_message,
                tv_parity_target = EXCLUDED.tv_parity_target,
                tv_parity_checked_at = EXCLUDED.tv_parity_checked_at,
                tv_parity_metrics = EXCLUDED.tv_parity_metrics,
                cpu_gpu_parity_status = EXCLUDED.cpu_gpu_parity_status,
                cpu_gpu_parity_summary = EXCLUDED.cpu_gpu_parity_summary,
                cpu_gpu_parity_message = EXCLUDED.cpu_gpu_parity_message,
                cpu_gpu_parity_checked_at = EXCLUDED.cpu_gpu_parity_checked_at,
                cpu_gpu_parity_metrics = EXCLUDED.cpu_gpu_parity_metrics,
                cpu_gpu_exact_parity_status = EXCLUDED.cpu_gpu_exact_parity_status,
                cpu_gpu_exact_parity_summary = EXCLUDED.cpu_gpu_exact_parity_summary,
                cpu_gpu_exact_parity_message = EXCLUDED.cpu_gpu_exact_parity_message,
                cpu_gpu_exact_parity_checked_at = EXCLUDED.cpu_gpu_exact_parity_checked_at,
                cpu_gpu_exact_parity_metrics = EXCLUDED.cpu_gpu_exact_parity_metrics,
                cpu_gpu_fast_parity_status = EXCLUDED.cpu_gpu_fast_parity_status,
                cpu_gpu_fast_parity_summary = EXCLUDED.cpu_gpu_fast_parity_summary,
                cpu_gpu_fast_parity_message = EXCLUDED.cpu_gpu_fast_parity_message,
                cpu_gpu_fast_parity_checked_at = EXCLUDED.cpu_gpu_fast_parity_checked_at,
                cpu_gpu_fast_parity_metrics = EXCLUDED.cpu_gpu_fast_parity_metrics,
                performance_status = EXCLUDED.performance_status,
                performance_summary = EXCLUDED.performance_summary,
                performance_message = EXCLUDED.performance_message,
                performance_target = EXCLUDED.performance_target,
                performance_checked_at = EXCLUDED.performance_checked_at,
                cpu_runtime_ms = EXCLUDED.cpu_runtime_ms,
                gpu_exact_runtime_ms = EXCLUDED.gpu_exact_runtime_ms,
                gpu_fast_runtime_ms = EXCLUDED.gpu_fast_runtime_ms,
                engine_debug_required = CASE
                    WHEN strategy_engine_status.last_status IN ('queued', 'running', 'failed') THEN TRUE
                    ELSE EXCLUDED.engine_debug_required
                END,
                updated_at = now()
            "#,
        )
        .bind(req.strategy_id)
        .bind(req.engine_debug_required)
        .bind(req.tv_parity_status)
        .bind(req.tv_parity_summary)
        .bind(req.tv_parity_message)
        .bind(req.tv_parity_target)
        .bind(req.tv_parity_checked_at)
        .bind(req.tv_parity_metrics)
        .bind(req.cpu_gpu_parity_status)
        .bind(req.cpu_gpu_parity_summary)
        .bind(req.cpu_gpu_parity_message)
        .bind(req.cpu_gpu_parity_checked_at)
        .bind(req.cpu_gpu_parity_metrics)
        .bind(req.cpu_gpu_exact_parity_status)
        .bind(req.cpu_gpu_exact_parity_summary)
        .bind(req.cpu_gpu_exact_parity_message)
        .bind(req.cpu_gpu_exact_parity_checked_at)
        .bind(req.cpu_gpu_exact_parity_metrics)
        .bind(req.cpu_gpu_fast_parity_status)
        .bind(req.cpu_gpu_fast_parity_summary)
        .bind(req.cpu_gpu_fast_parity_message)
        .bind(req.cpu_gpu_fast_parity_checked_at)
        .bind(req.cpu_gpu_fast_parity_metrics)
        .bind(req.performance_status)
        .bind(req.performance_summary)
        .bind(req.performance_message)
        .bind(req.performance_target)
        .bind(req.performance_checked_at)
        .bind(req.cpu_runtime_ms)
        .bind(req.gpu_exact_runtime_ms)
        .bind(req.gpu_fast_runtime_ms)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn list_restart_compile_candidates(
        &self,
    ) -> Result<Vec<RestartCompileCandidate>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT es.strategy_id, s.owner_id
            FROM strategy_engine_status es
            JOIN strategies s ON s.id = es.strategy_id
            WHERE es.last_status IN ('queued', 'running')
            ORDER BY es.updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| RestartCompileCandidate {
                strategy_id: row.get("strategy_id"),
                owner_id: row.get("owner_id"),
            })
            .collect())
    }
}
