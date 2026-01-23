CREATE TABLE IF NOT EXISTS compiled_ir (
    ir_id TEXT PRIMARY KEY,
    ir_hash TEXT NOT NULL,
    pine_version TEXT NOT NULL,
    strict_mode BOOLEAN NOT NULL,
    dynamic_requests BOOLEAN NOT NULL,
    max_lookback INTEGER NOT NULL,
    library_paths TEXT[] NOT NULL DEFAULT '{}'::text[],
    source_path TEXT,
    engine_version TEXT NOT NULL,
    engine_semantics_version TEXT NOT NULL,
    program JSONB NOT NULL,
    diagnostics JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_compiled_ir_hash ON compiled_ir(ir_hash);
CREATE INDEX IF NOT EXISTS idx_compiled_ir_updated_at ON compiled_ir(updated_at);
