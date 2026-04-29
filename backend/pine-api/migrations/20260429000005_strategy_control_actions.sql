CREATE TABLE IF NOT EXISTS strategy_control_actions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    script_id UUID NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    requested_action TEXT NOT NULL,
    outcome TEXT NOT NULL,
    applied BOOLEAN NOT NULL DEFAULT FALSE,
    reason TEXT NOT NULL,
    error TEXT,
    decision_state TEXT NOT NULL,
    decision_action TEXT NOT NULL,
    bot_id UUID REFERENCES bots(id) ON DELETE SET NULL,
    optimizer_run_id UUID REFERENCES optimizer_runs(id) ON DELETE SET NULL,
    schedule_id UUID REFERENCES optimizer_schedules(id) ON DELETE SET NULL,
    compile_job_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_strategy_control_actions_user_created
    ON strategy_control_actions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_control_actions_script_created
    ON strategy_control_actions(user_id, script_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_control_actions_bot_created
    ON strategy_control_actions(user_id, bot_id, created_at DESC)
    WHERE bot_id IS NOT NULL;
