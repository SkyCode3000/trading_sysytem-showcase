use super::*;

impl StrategyEngineStatusRepository {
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
}
