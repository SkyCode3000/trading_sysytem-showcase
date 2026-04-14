use super::*;

impl ScriptEngineStatusRepository {
    pub async fn upsert_debug_artifacts(
        &self,
        req: StrategyEngineDebugArtifactsUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO script_engine_status (
                script_id,
                last_status,
                last_status_updated_at,
                engine_debug_required,
                tv_golden_status,
                tv_golden_reason,
                tv_golden_runtime_message_code,
                tv_golden_runtime_message,
                tv_golden_checked_at,
                last_tv_run_session_id,
                last_tv_run_report_path,
                last_tv_run_local_report_path,
                last_tv_run_bars_path,
                last_tv_run_logs_path,
                last_tv_run_trades_path,
                last_tv_run_table_data_path,
                last_tv_run_local_table_data_path,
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
                $10,
                $11,
                $12,
                $13,
                $14,
                $15,
                $16,
                now(),
                now()
            )
            ON CONFLICT (script_id) DO UPDATE SET
                tv_golden_status = EXCLUDED.tv_golden_status,
                tv_golden_reason = EXCLUDED.tv_golden_reason,
                tv_golden_runtime_message_code = EXCLUDED.tv_golden_runtime_message_code,
                tv_golden_runtime_message = EXCLUDED.tv_golden_runtime_message,
                tv_golden_checked_at = EXCLUDED.tv_golden_checked_at,
                last_tv_run_session_id = EXCLUDED.last_tv_run_session_id,
                last_tv_run_report_path = EXCLUDED.last_tv_run_report_path,
                last_tv_run_local_report_path = EXCLUDED.last_tv_run_local_report_path,
                last_tv_run_bars_path = EXCLUDED.last_tv_run_bars_path,
                last_tv_run_logs_path = EXCLUDED.last_tv_run_logs_path,
                last_tv_run_trades_path = EXCLUDED.last_tv_run_trades_path,
                last_tv_run_table_data_path = EXCLUDED.last_tv_run_table_data_path,
                last_tv_run_local_table_data_path = EXCLUDED.last_tv_run_local_table_data_path,
                last_tv_run_golden_screenshot_path = EXCLUDED.last_tv_run_golden_screenshot_path,
                last_tv_run_local_screenshot_path = EXCLUDED.last_tv_run_local_screenshot_path,
                updated_at = now()
            "#,
        )
        .bind(req.script_id)
        .bind(req.tv_golden_status)
        .bind(req.tv_golden_reason)
        .bind(req.tv_golden_runtime_message_code)
        .bind(req.tv_golden_runtime_message)
        .bind(req.tv_golden_checked_at)
        .bind(req.last_tv_run_session_id)
        .bind(req.last_tv_run_report_path)
        .bind(req.last_tv_run_local_report_path)
        .bind(req.last_tv_run_bars_path)
        .bind(req.last_tv_run_logs_path)
        .bind(req.last_tv_run_trades_path)
        .bind(req.last_tv_run_table_data_path)
        .bind(req.last_tv_run_local_table_data_path)
        .bind(req.last_tv_run_golden_screenshot_path)
        .bind(req.last_tv_run_local_screenshot_path)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
