CREATE TABLE IF NOT EXISTS strategy_passport_artifacts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    script_id UUID NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
    certification_job_id UUID REFERENCES strategy_certification_jobs(id) ON DELETE SET NULL,
    artifact_key TEXT NOT NULL,
    readiness_state TEXT NOT NULL,
    trust_score DOUBLE PRECISION NOT NULL,
    risk_level TEXT NOT NULL,
    code_checksum TEXT NOT NULL,
    grid_hash TEXT,
    market_slots INTEGER NOT NULL DEFAULT 0,
    coverage_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    confidence_score DOUBLE PRECISION,
    evidence JSONB NOT NULL,
    passport JSONB NOT NULL,
    snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_strategy_passport_artifacts_certification_job
    ON strategy_passport_artifacts(certification_job_id)
    WHERE certification_job_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_strategy_passport_artifacts_user_script_created
    ON strategy_passport_artifacts(user_id, script_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_passport_artifacts_user_key
    ON strategy_passport_artifacts(user_id, script_id, artifact_key);
