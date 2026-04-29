CREATE TABLE IF NOT EXISTS optimizer_health_policies (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schedule_id UUID NOT NULL REFERENCES optimizer_schedules(id) ON DELETE CASCADE,
    bot_id UUID REFERENCES bots(id) ON DELETE SET NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    action_mode TEXT NOT NULL DEFAULT 'observe',
    start_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.76,
    stop_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.45,
    max_degradation DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    cooldown_minutes INTEGER NOT NULL DEFAULT 60,
    close_position_on_disable BOOLEAN NOT NULL DEFAULT FALSE,
    last_action TEXT,
    last_action_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT optimizer_health_policies_action_mode_check
        CHECK (action_mode IN ('observe', 'notify', 'auto_control')),
    CONSTRAINT optimizer_health_policies_threshold_order_check
        CHECK (stop_threshold <= start_threshold),
    CONSTRAINT optimizer_health_policies_user_schedule_unique
        UNIQUE (user_id, schedule_id)
);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_policies_user_updated
    ON optimizer_health_policies(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_policies_schedule
    ON optimizer_health_policies(schedule_id);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_policies_bot
    ON optimizer_health_policies(bot_id)
    WHERE bot_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS optimizer_health_policy_actions (
    id UUID PRIMARY KEY,
    policy_id UUID NOT NULL REFERENCES optimizer_health_policies(id) ON DELETE CASCADE,
    snapshot_id UUID REFERENCES optimizer_health_snapshots(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schedule_id UUID REFERENCES optimizer_schedules(id) ON DELETE SET NULL,
    bot_id UUID REFERENCES bots(id) ON DELETE SET NULL,
    action_mode TEXT NOT NULL,
    action TEXT NOT NULL,
    applied BOOLEAN NOT NULL DEFAULT FALSE,
    reason TEXT NOT NULL,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_policy_actions_user_created
    ON optimizer_health_policy_actions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_optimizer_health_policy_actions_policy_created
    ON optimizer_health_policy_actions(policy_id, created_at DESC);
