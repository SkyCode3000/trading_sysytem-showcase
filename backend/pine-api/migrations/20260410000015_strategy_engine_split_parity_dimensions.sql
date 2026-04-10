ALTER TABLE strategy_engine_status
    ADD COLUMN IF NOT EXISTS cpu_gpu_exact_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_exact_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_exact_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_exact_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cpu_gpu_exact_parity_metrics JSONB,
    ADD COLUMN IF NOT EXISTS cpu_gpu_fast_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_fast_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_fast_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_fast_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cpu_gpu_fast_parity_metrics JSONB;

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_cpu_gpu_exact_parity
    ON strategy_engine_status(cpu_gpu_exact_parity_status, cpu_gpu_exact_parity_checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_cpu_gpu_fast_parity
    ON strategy_engine_status(cpu_gpu_fast_parity_status, cpu_gpu_fast_parity_checked_at DESC);
