ALTER TABLE tradingview_golden_captures
    ALTER COLUMN trades_xlsx_path DROP NOT NULL,
    ALTER COLUMN trades_xlsx_sha256 DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS capture_status TEXT NOT NULL DEFAULT 'usable',
    ADD COLUMN IF NOT EXISTS no_golden_reason TEXT,
    ADD COLUMN IF NOT EXISTS runtime_message_code TEXT,
    ADD COLUMN IF NOT EXISTS runtime_message TEXT,
    ADD COLUMN IF NOT EXISTS runtime_messages JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS external_bars_path TEXT,
    ADD COLUMN IF NOT EXISTS external_bars_sha256 TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tradingview_golden_captures_report_bars_dedupe
    ON tradingview_golden_captures(script_id, script_version, symbol, timeframe, report_sha256, bars_sha256);

CREATE INDEX IF NOT EXISTS idx_tradingview_golden_captures_status
    ON tradingview_golden_captures(capture_status, created_at DESC);
