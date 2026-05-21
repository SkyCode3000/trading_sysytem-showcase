CREATE TABLE IF NOT EXISTS exchange_calibration_profiles (
    id UUID PRIMARY KEY,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    liquidity_regime TEXT NOT NULL,
    observation_count BIGINT NOT NULL DEFAULT 0,
    profile JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (venue, symbol, timeframe, liquidity_regime)
);

CREATE INDEX IF NOT EXISTS idx_exchange_calibration_profiles_lookup
    ON exchange_calibration_profiles (venue, symbol, timeframe, liquidity_regime);
