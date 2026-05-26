CREATE TABLE IF NOT EXISTS ai_gateway_runs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    surface TEXT NOT NULL,
    task TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT,
    request_id TEXT,
    conversation_id UUID,
    context_hash TEXT,
    source TEXT NOT NULL,
    status TEXT NOT NULL,
    intent_mode TEXT,
    proposed_capability_id TEXT,
    requires_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
    safety_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    usage JSONB,
    latency_ms BIGINT,
    error TEXT,
    redacted_preview TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_gateway_runs_user_created
    ON ai_gateway_runs(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_gateway_runs_surface_created
    ON ai_gateway_runs(surface, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_gateway_runs_request_id
    ON ai_gateway_runs(request_id)
    WHERE request_id IS NOT NULL;
