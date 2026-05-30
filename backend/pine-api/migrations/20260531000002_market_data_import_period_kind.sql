ALTER TABLE market_data_imports
    ADD COLUMN IF NOT EXISTS period_kind TEXT NOT NULL DEFAULT 'monthly';

ALTER TABLE market_data_imports
    DROP CONSTRAINT IF EXISTS market_data_imports_source_market_type_data_kind_symbol_timeframe_period_start_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_market_data_imports_period
    ON market_data_imports(source, market_type, data_kind, period_kind, symbol, timeframe, period_start);
