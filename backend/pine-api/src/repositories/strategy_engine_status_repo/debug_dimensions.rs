use super::*;

impl StrategyEngineStatusRepository {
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
}
