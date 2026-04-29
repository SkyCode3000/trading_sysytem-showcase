CREATE TABLE IF NOT EXISTS optimizer_health_snapshots (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    run_id UUID REFERENCES optimizer_runs(id) ON DELETE SET NULL,
    schedule_id UUID REFERENCES optimizer_schedules(id) ON DELETE SET NULL,
    strategy_key TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    script_id TEXT,
    name TEXT,
    symbols TEXT[] NOT NULL DEFAULT '{}',
    timeframes TEXT[] NOT NULL DEFAULT '{}',
    execution_mode TEXT NOT NULL,
    sort_by TEXT NOT NULL,
    top_k INTEGER NOT NULL DEFAULT 0,
    health_score DOUBLE PRECISION NOT NULL,
    raw_health_state TEXT NOT NULL,
    monitor_state TEXT NOT NULL,
    previous_monitor_state TEXT,
    state_changed BOOLEAN NOT NULL DEFAULT FALSE,
    transition_reason TEXT,
    short_health DOUBLE PRECISION,
    mid_health DOUBLE PRECISION,
    long_health DOUBLE PRECISION,
    weighted_window_score DOUBLE PRECISION,
    stability_ratio DOUBLE PRECISION,
    degradation_penalty DOUBLE PRECISION NOT NULL DEFAULT 0,
    fragility_penalty DOUBLE PRECISION NOT NULL DEFAULT 0,
    confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    performance_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    stability_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    execution_score DOUBLE PRECISION,
    best_result JSONB,
    health JSONB NOT NULL,
    adaptive_diagnostics JSONB,
    request_summary JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_snapshots_user_created
    ON optimizer_health_snapshots(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_snapshots_user_scope_created
    ON optimizer_health_snapshots(user_id, scope_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_snapshots_user_strategy_created
    ON optimizer_health_snapshots(user_id, strategy_key, created_at DESC);
