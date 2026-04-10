ALTER TABLE strategy_engine_status
    ADD COLUMN IF NOT EXISTS tv_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS tv_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS tv_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS tv_parity_target TEXT,
    ADD COLUMN IF NOT EXISTS tv_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS tv_parity_metrics JSONB,
    ADD COLUMN IF NOT EXISTS cpu_gpu_parity_status TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_parity_summary TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_parity_message TEXT,
    ADD COLUMN IF NOT EXISTS cpu_gpu_parity_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cpu_gpu_parity_metrics JSONB,
    ADD COLUMN IF NOT EXISTS performance_status TEXT,
    ADD COLUMN IF NOT EXISTS performance_summary TEXT,
    ADD COLUMN IF NOT EXISTS performance_message TEXT,
    ADD COLUMN IF NOT EXISTS performance_target TEXT,
    ADD COLUMN IF NOT EXISTS performance_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cpu_runtime_ms DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS gpu_exact_runtime_ms DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS gpu_fast_runtime_ms DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_tv_parity
    ON strategy_engine_status(tv_parity_status, tv_parity_checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_cpu_gpu_parity
    ON strategy_engine_status(cpu_gpu_parity_status, cpu_gpu_parity_checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_engine_status_performance
    ON strategy_engine_status(performance_status, performance_checked_at DESC);
