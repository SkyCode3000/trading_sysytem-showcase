ALTER TABLE optimizer_health_snapshots
    ADD COLUMN IF NOT EXISTS regime_score DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS regime_label TEXT,
    ADD COLUMN IF NOT EXISTS regime_confidence DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS idx_optimizer_health_snapshots_user_regime_created
    ON optimizer_health_snapshots(user_id, regime_label, created_at DESC)
    WHERE regime_label IS NOT NULL;

ALTER TABLE optimizer_health_policies
    ADD COLUMN IF NOT EXISTS min_regime_score DOUBLE PRECISION NOT NULL DEFAULT 0.55;
