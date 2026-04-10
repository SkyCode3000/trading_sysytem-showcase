ALTER TABLE strategy_engine_status
    ADD COLUMN IF NOT EXISTS last_tv_run_session_id TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_report_path TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_local_report_path TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_bars_path TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_logs_path TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_trades_path TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_golden_screenshot_path TEXT,
    ADD COLUMN IF NOT EXISTS last_tv_run_local_screenshot_path TEXT;
