use super::*;

impl ScriptEngineStatusRepository {
    pub async fn upsert_table_parity(
        &self,
        req: StrategyEngineTableParityUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO script_engine_status (
                script_id,
                last_status,
                last_status_updated_at,
                engine_debug_required,
                table_parity_status,
                table_parity_summary,
                table_parity_message,
                table_parity_target,
                table_parity_checked_at,
                table_parity_metrics,
                last_tv_run_local_table_data_path,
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
                now(),
                now()
            )
            ON CONFLICT (script_id) DO UPDATE SET
                table_parity_status = EXCLUDED.table_parity_status,
                table_parity_summary = EXCLUDED.table_parity_summary,
                table_parity_message = EXCLUDED.table_parity_message,
                table_parity_target = EXCLUDED.table_parity_target,
                table_parity_checked_at = EXCLUDED.table_parity_checked_at,
                table_parity_metrics = EXCLUDED.table_parity_metrics,
                last_tv_run_local_table_data_path = EXCLUDED.last_tv_run_local_table_data_path,
                last_status = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status = 'failed'
                    THEN 'completed'
                    ELSE script_engine_status.last_status
                END,
                last_stage = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status = 'failed'
                    THEN 'local_compare'
                    ELSE script_engine_status.last_stage
                END,
                last_error = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status NOT IN ('queued', 'running')
                    THEN NULL
                    ELSE script_engine_status.last_error
                END,
                last_success_at = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status NOT IN ('queued', 'running')
                    THEN COALESCE(script_engine_status.last_success_at, now())
                    ELSE script_engine_status.last_success_at
                END,
                last_failure_at = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status NOT IN ('queued', 'running')
                    THEN NULL
                    ELSE script_engine_status.last_failure_at
                END,
                last_failure_stage = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status NOT IN ('queued', 'running')
                    THEN NULL
                    ELSE script_engine_status.last_failure_stage
                END,
                last_failure_error = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status NOT IN ('queued', 'running')
                    THEN NULL
                    ELSE script_engine_status.last_failure_error
                END,
                last_status_updated_at = CASE
                    WHEN NOT EXCLUDED.engine_debug_required
                        AND script_engine_status.last_status = 'failed'
                    THEN now()
                    ELSE script_engine_status.last_status_updated_at
                END,
                engine_debug_required = CASE
                    WHEN script_engine_status.last_status IN ('queued', 'running') THEN TRUE
                    ELSE EXCLUDED.engine_debug_required
                END,
                updated_at = now()
            "#,
        )
        .bind(req.script_id)
        .bind(req.engine_debug_required)
        .bind(req.table_parity_status)
        .bind(req.table_parity_summary)
        .bind(req.table_parity_message)
        .bind(req.table_parity_target)
        .bind(req.table_parity_checked_at)
        .bind(req.table_parity_metrics)
        .bind(req.last_tv_run_local_table_data_path)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
