ALTER TABLE ops_executions
    ADD COLUMN IF NOT EXISTS result JSONB;
