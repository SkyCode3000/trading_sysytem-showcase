ALTER TABLE optimizer_grid_presets
    ADD COLUMN IF NOT EXISTS scope JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS optimizer_schedules (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    strategy_id UUID NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    cadence JSONB NOT NULL,
    request JSONB NOT NULL,
    next_run_at TIMESTAMPTZ NULL,
    last_run_at TIMESTAMPTZ NULL,
    last_error TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_optimizer_schedules_user_updated
    ON optimizer_schedules(user_id, updated_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_optimizer_schedules_due
    ON optimizer_schedules(enabled, next_run_at)
    WHERE enabled = TRUE AND next_run_at IS NOT NULL;
