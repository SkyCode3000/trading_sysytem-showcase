CREATE TABLE IF NOT EXISTS tradingview_golden_captures (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    script_id uuid NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
    script_version integer NOT NULL,
    symbol text NOT NULL,
    timeframe text NOT NULL,
    source_session_id text NOT NULL,
    artifact_dir text NOT NULL,
    report_path text NOT NULL,
    bars_path text NOT NULL,
    trades_xlsx_path text NOT NULL,
    logs_csv_path text,
    golden_screenshot_path text,
    report_sha256 text NOT NULL,
    bars_sha256 text NOT NULL,
    trades_xlsx_sha256 text NOT NULL,
    logs_csv_sha256 text,
    golden_screenshot_sha256 text,
    closed_trades_count integer NOT NULL,
    bars_count integer NOT NULL,
    first_bar_time bigint,
    last_bar_time bigint,
    captured_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (script_id, script_version, symbol, timeframe, bars_sha256, trades_xlsx_sha256)
);

CREATE INDEX IF NOT EXISTS idx_tradingview_golden_captures_script
    ON tradingview_golden_captures(script_id, script_version, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tradingview_golden_captures_symbol
    ON tradingview_golden_captures(symbol, timeframe, created_at DESC);
