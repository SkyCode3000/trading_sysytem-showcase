ALTER TABLE optimizer_runs
    ADD COLUMN IF NOT EXISTS queued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS processed_configs BIGINT,
    ADD COLUMN IF NOT EXISTS progress DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS error TEXT;

UPDATE optimizer_runs
SET queued_at = created_at
WHERE queued_at IS NULL;

UPDATE optimizer_runs
SET updated_at = created_at
WHERE updated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_optimizer_runs_user_status
    ON optimizer_runs(user_id, status, created_at DESC);
