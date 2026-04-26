ALTER TABLE backtest_perf_runs
    ADD COLUMN IF NOT EXISTS benchmark_label TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_backtest_perf_runs_benchmark_lookup
    ON backtest_perf_runs (
        source_sha256,
        symbol,
        timeframe,
        bars_limit,
        bars_count,
        benchmark_label,
        detailed_runtime_profiling,
        recorded_at DESC
    );
