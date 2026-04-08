CREATE TABLE IF NOT EXISTS strategy_engine_status (
    strategy_id UUID PRIMARY KEY REFERENCES strategies(id) ON DELETE CASCADE,
    last_job_id TEXT,
    last_version INTEGER,
    last_status TEXT NOT NULL DEFAULT 'not_started',
    last_stage TEXT,
    last_message TEXT,
    last_error TEXT,
    last_ir_id TEXT,
    last_ir_hash TEXT,
    last_started_at TIMESTAMPTZ,
    last_finished_at TIMESTAMPTZ,
    last_status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_success_at TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ,
    last_failure_stage TEXT,
    last_failure_error TEXT,
    failure_count BIGINT NOT NULL DEFAULT 0,
    engine_debug_required BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_debug
    ON strategy_engine_status(engine_debug_required, last_failure_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_updated
    ON strategy_engine_status(last_status_updated_at DESC);
