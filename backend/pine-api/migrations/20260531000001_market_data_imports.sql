CREATE TABLE IF NOT EXISTS market_data_imports (
    id UUID PRIMARY KEY,
    source TEXT NOT NULL,
    market_type TEXT NOT NULL,
    data_kind TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    url TEXT NOT NULL,
    checksum_url TEXT,
    checksum_sha256 TEXT,
    downloaded_sha256 TEXT,
    zip_bytes BIGINT NOT NULL DEFAULT 0,
    rows_seen BIGINT NOT NULL DEFAULT 0,
    rows_inserted BIGINT NOT NULL DEFAULT 0,
    rows_updated BIGINT NOT NULL DEFAULT 0,
    rows_unchanged BIGINT NOT NULL DEFAULT 0,
    duplicates_in_file BIGINT NOT NULL DEFAULT 0,
    gaps_detected BIGINT NOT NULL DEFAULT 0,
    first_open_time BIGINT,
    last_open_time BIGINT,
    status TEXT NOT NULL,
    error TEXT,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (source, market_type, data_kind, symbol, timeframe, period_start)
);

CREATE INDEX IF NOT EXISTS idx_market_data_imports_symbol_timeframe
    ON market_data_imports(symbol, timeframe, period_start DESC);

CREATE INDEX IF NOT EXISTS idx_market_data_imports_status_updated
    ON market_data_imports(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS market_data_import_gaps (
    id BIGSERIAL PRIMARY KEY,
    import_id UUID NOT NULL REFERENCES market_data_imports(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    expected_open_time BIGINT NOT NULL,
    actual_open_time BIGINT NOT NULL,
    missing_bars BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_market_data_import_gaps_import
    ON market_data_import_gaps(import_id, expected_open_time);
