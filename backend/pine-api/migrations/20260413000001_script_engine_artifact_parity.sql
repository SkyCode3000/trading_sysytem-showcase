ALTER TABLE script_engine_status
    ADD COLUMN IF NOT EXISTS xlsx_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS xlsx_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS xlsx_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS xlsx_parity_target TEXT,
    ADD COLUMN IF NOT EXISTS xlsx_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS xlsx_parity_metrics JSONB,
    ADD COLUMN IF NOT EXISTS logs_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS logs_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS logs_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS logs_parity_target TEXT,
    ADD COLUMN IF NOT EXISTS logs_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS logs_parity_metrics JSONB;

CREATE INDEX IF NOT EXISTS idx_script_engine_status_xlsx_parity
    ON script_engine_status(xlsx_parity_status, xlsx_parity_checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_script_engine_status_logs_parity
    ON script_engine_status(logs_parity_status, logs_parity_checked_at DESC);
