CREATE INDEX IF NOT EXISTS idx_user_action_events_created_at
    ON user_action_events(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_action_events_success_time
    ON user_action_events(success, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_roles_role_active
    ON user_roles(role_id)
    WHERE revoked_at IS NULL;
