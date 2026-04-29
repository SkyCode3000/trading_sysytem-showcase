ALTER TABLE optimizer_health_policies
    ADD COLUMN IF NOT EXISTS pre_start_verification BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS min_verification_score_ratio DOUBLE PRECISION NOT NULL DEFAULT 0.90,
    ADD COLUMN IF NOT EXISTS min_verification_trades INTEGER NOT NULL DEFAULT 1;
