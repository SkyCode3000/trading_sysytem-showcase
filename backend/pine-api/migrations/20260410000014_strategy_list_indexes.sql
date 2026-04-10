CREATE INDEX IF NOT EXISTS idx_strategies_owner_updated
    ON strategies(owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategies_public_updated
    ON strategies(is_public, updated_at DESC)
    WHERE is_public = true;
