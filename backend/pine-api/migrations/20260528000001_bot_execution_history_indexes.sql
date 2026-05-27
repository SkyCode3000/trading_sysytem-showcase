CREATE INDEX IF NOT EXISTS idx_bot_orders_bot_created_desc
    ON bot_orders (bot_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bot_fills_bot_timestamp_desc
    ON bot_fills (bot_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_bot_runs_bot_started_desc
    ON bot_runs (bot_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_bot_runs_bot_active
    ON bot_runs (bot_id)
    WHERE stopped_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_bots_owner_updated_desc
    ON bots (owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_bots_owner_script_updated_desc
    ON bots (owner_id, script_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_bots_status_updated_asc
    ON bots (status, updated_at ASC)
    WHERE status IN ('starting', 'running');
