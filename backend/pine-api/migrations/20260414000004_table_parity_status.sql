ALTER TABLE script_engine_status
    ADD COLUMN IF NOT EXISTS table_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS table_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS table_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS table_parity_target TEXT,
    ADD COLUMN IF NOT EXISTS table_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS table_parity_metrics JSONB,
    ADD COLUMN IF NOT EXISTS last_tv_run_local_table_data_path TEXT;
