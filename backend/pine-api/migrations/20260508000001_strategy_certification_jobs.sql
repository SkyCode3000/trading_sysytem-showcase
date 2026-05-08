CREATE TABLE IF NOT EXISTS strategy_certification_jobs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    script_id UUID NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued',
    stage TEXT NOT NULL DEFAULT 'queued',
    stage_label TEXT NOT NULL DEFAULT 'Queued',
    message TEXT NOT NULL DEFAULT 'Certification queued.',
    detail TEXT,
    progress DOUBLE PRECISION NOT NULL DEFAULT 0,
    stage_progress DOUBLE PRECISION,
    current_optimizer_run_id UUID REFERENCES optimizer_runs(id) ON DELETE SET NULL,
    compile_job_id TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_strategy_certification_jobs_user_created
    ON strategy_certification_jobs(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_certification_jobs_script_created
    ON strategy_certification_jobs(user_id, script_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_certification_jobs_active
    ON strategy_certification_jobs(user_id, script_id, updated_at DESC)
    WHERE status IN ('queued', 'running');
