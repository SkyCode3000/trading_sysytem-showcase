use super::*;

impl ScriptEngineStatusRepository {
    pub async fn upsert_compile_status(
        &self,
        req: ScriptEngineStatusUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO script_engine_status (
                script_id,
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
            ON CONFLICT (script_id) DO UPDATE SET
                last_job_id = EXCLUDED.last_job_id,
                last_version = EXCLUDED.last_version,
                last_status = EXCLUDED.last_status,
                last_stage = EXCLUDED.last_stage,
                last_message = EXCLUDED.last_message,
                last_error = CASE
                    WHEN EXCLUDED.last_status = 'completed' AND NOT EXCLUDED.engine_debug_required THEN NULL
                    ELSE EXCLUDED.last_error
                END,
                last_ir_id = EXCLUDED.last_ir_id,
                last_ir_hash = EXCLUDED.last_ir_hash,
                last_started_at = EXCLUDED.last_started_at,
                last_finished_at = EXCLUDED.last_finished_at,
                last_status_updated_at = EXCLUDED.last_status_updated_at,
                last_success_at = COALESCE(EXCLUDED.last_success_at, script_engine_status.last_success_at),
                last_failure_at = CASE
                    WHEN EXCLUDED.engine_debug_required THEN COALESCE(EXCLUDED.last_failure_at, script_engine_status.last_failure_at)
                    ELSE NULL
                END,
                last_failure_stage = CASE
                    WHEN EXCLUDED.engine_debug_required THEN COALESCE(EXCLUDED.last_failure_stage, script_engine_status.last_failure_stage)
                    ELSE NULL
                END,
                last_failure_error = CASE
                    WHEN EXCLUDED.engine_debug_required THEN COALESCE(EXCLUDED.last_failure_error, script_engine_status.last_failure_error)
                    ELSE NULL
                END,
                failure_count = script_engine_status.failure_count + $17,
                engine_debug_required = CASE
                    WHEN EXCLUDED.last_status IN ('completed', 'failed') THEN EXCLUDED.engine_debug_required
                    ELSE script_engine_status.engine_debug_required
                END,
                updated_at = now()
            "#,
        )
        .bind(req.script_id)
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
        script_id: Uuid,
        version: i32,
        message: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO script_engine_status (
                script_id,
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
            ON CONFLICT (script_id) DO UPDATE SET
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
                table_parity_status = NULL,
                table_parity_summary = NULL,
                table_parity_message = NULL,
                table_parity_target = NULL,
                table_parity_checked_at = NULL,
                table_parity_metrics = NULL,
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
                last_tv_run_table_data_path = NULL,
                last_tv_run_local_table_data_path = NULL,
                last_tv_run_golden_screenshot_path = NULL,
                last_tv_run_local_screenshot_path = NULL,
                engine_debug_required = FALSE,
                updated_at = now()
            "#,
        )
        .bind(script_id)
        .bind(version)
        .bind(message)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
