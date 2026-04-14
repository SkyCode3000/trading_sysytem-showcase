ALTER TABLE tradingview_golden_captures
    ADD COLUMN IF NOT EXISTS table_data_csv_path TEXT,
    ADD COLUMN IF NOT EXISTS table_data_csv_sha256 TEXT;

ALTER TABLE script_engine_status
    ADD COLUMN IF NOT EXISTS last_tv_run_table_data_path TEXT;
