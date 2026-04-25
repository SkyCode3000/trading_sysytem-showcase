CREATE TABLE IF NOT EXISTS backtest_perf_runs (
    id BIGSERIAL PRIMARY KEY,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source_path TEXT NOT NULL,
    source_sha256 TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    bars_limit BIGINT NOT NULL,
    bars_count BIGINT NOT NULL,
    repeats INTEGER NOT NULL,
    warmup_runs INTEGER NOT NULL DEFAULT 0,
    detailed_runtime_profiling BOOLEAN NOT NULL DEFAULT FALSE,
    source_load_ms DOUBLE PRECISION NOT NULL,
    compile_wall_ms DOUBLE PRECISION NOT NULL,
    compile_core_ms DOUBLE PRECISION NOT NULL,
    bars_load_ms DOUBLE PRECISION NOT NULL,
    interp_init_ms_min DOUBLE PRECISION NOT NULL,
    interp_init_ms_median DOUBLE PRECISION NOT NULL,
    interp_init_ms_max DOUBLE PRECISION NOT NULL,
    run_ms_min DOUBLE PRECISION NOT NULL,
    run_ms_median DOUBLE PRECISION NOT NULL,
    run_ms_max DOUBLE PRECISION NOT NULL,
    total_ms_min DOUBLE PRECISION NOT NULL,
    total_ms_median DOUBLE PRECISION NOT NULL,
    total_ms_max DOUBLE PRECISION NOT NULL,
    sample_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    git_commit TEXT
);

CREATE INDEX IF NOT EXISTS idx_backtest_perf_runs_lookup
    ON backtest_perf_runs (source_sha256, symbol, timeframe, bars_limit, recorded_at DESC);
