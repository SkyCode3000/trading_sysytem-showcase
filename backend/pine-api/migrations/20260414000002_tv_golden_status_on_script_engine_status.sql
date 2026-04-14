ALTER TABLE script_engine_status
    ADD COLUMN IF NOT EXISTS tv_golden_status TEXT,
    ADD COLUMN IF NOT EXISTS tv_golden_reason TEXT,
    ADD COLUMN IF NOT EXISTS tv_golden_runtime_message_code TEXT,
    ADD COLUMN IF NOT EXISTS tv_golden_runtime_message TEXT,
    ADD COLUMN IF NOT EXISTS tv_golden_checked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_script_engine_status_tv_golden
    ON script_engine_status(tv_golden_status, tv_golden_checked_at DESC);
