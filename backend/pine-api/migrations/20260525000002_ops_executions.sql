CREATE TABLE IF NOT EXISTS ops_executions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    capability_id TEXT NOT NULL,
    capability_kind TEXT NOT NULL,
    surface TEXT NOT NULL,
    risk_level TEXT NOT NULL,
    request_id TEXT,
    status TEXT NOT NULL,
    params_preview JSONB NOT NULL DEFAULT '{}'::jsonb,
    result_preview JSONB,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ops_executions_user_created
    ON ops_executions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_executions_capability_created
    ON ops_executions(capability_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_executions_request_id
    ON ops_executions(user_id, request_id)
    WHERE request_id IS NOT NULL;
