ALTER TABLE ai_gateway_runs
    ADD COLUMN IF NOT EXISTS error_code TEXT;

CREATE INDEX IF NOT EXISTS idx_ai_gateway_runs_error_code_created
    ON ai_gateway_runs(error_code, created_at DESC)
    WHERE error_code IS NOT NULL;
