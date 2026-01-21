CREATE TABLE IF NOT EXISTS optimizer_runs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT,
    status TEXT NOT NULL DEFAULT 'completed',
    request JSONB NOT NULL,
    result JSONB,
    total_configs BIGINT,
    execution_time_ms BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_optimizer_runs_user_created
    ON optimizer_runs(user_id, created_at DESC);
