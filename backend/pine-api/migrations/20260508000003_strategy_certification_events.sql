CREATE TABLE IF NOT EXISTS strategy_certification_events (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    script_id UUID NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
    certification_job_id UUID NOT NULL REFERENCES strategy_certification_jobs(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL DEFAULT 'progress',
    status TEXT NOT NULL,
    stage TEXT NOT NULL,
    stage_label TEXT NOT NULL,
    message TEXT NOT NULL,
    detail TEXT,
    progress DOUBLE PRECISION NOT NULL DEFAULT 0,
    stage_progress DOUBLE PRECISION,
    optimizer_run_id UUID REFERENCES optimizer_runs(id) ON DELETE SET NULL,
    compile_job_id TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_strategy_certification_events_job_created
    ON strategy_certification_events(certification_job_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_strategy_certification_events_user_script_created
    ON strategy_certification_events(user_id, script_id, created_at DESC);
