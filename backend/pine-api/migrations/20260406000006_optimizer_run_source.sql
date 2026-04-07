ALTER TABLE optimizer_runs
    ADD COLUMN IF NOT EXISTS trigger_source TEXT NOT NULL DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS schedule_id UUID REFERENCES optimizer_schedules(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_optimizer_runs_user_source_created
    ON optimizer_runs(user_id, trigger_source, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_optimizer_runs_schedule
    ON optimizer_runs(schedule_id)
    WHERE schedule_id IS NOT NULL;
