CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_strategies_name_trgm
    ON strategies USING gin (name gin_trgm_ops);
