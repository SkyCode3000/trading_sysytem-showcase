CREATE TABLE IF NOT EXISTS ops_confirmations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    capability_id TEXT NOT NULL,
    surface TEXT NOT NULL,
    request_id TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    params_preview JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_confirmations_pending_request
    ON ops_confirmations(user_id, request_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_ops_confirmations_user_created
    ON ops_confirmations(user_id, created_at DESC);
