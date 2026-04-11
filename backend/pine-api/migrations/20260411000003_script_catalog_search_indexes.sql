CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_scripts_name_trgm
    ON scripts USING gin (name gin_trgm_ops);
