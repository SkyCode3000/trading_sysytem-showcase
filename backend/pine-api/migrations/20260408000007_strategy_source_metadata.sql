CREATE TABLE IF NOT EXISTS strategy_source_metadata (
    strategy_id UUID PRIMARY KEY REFERENCES strategies(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('tradingview')),
    remote_name TEXT NOT NULL,
    external_id TEXT NOT NULL,
    detail_url TEXT NOT NULL,
    chart_url TEXT,
    preview_image_url TEXT,
    script_id_part TEXT,
    version_maj INTEGER,
    script_type TEXT,
    author_username TEXT,
    description TEXT,
    likes_count BIGINT,
    comments_count BIGINT,
    views_count BIGINT,
    downloads_count BIGINT,
    source_access TEXT,
    source_created_at TIMESTAMPTZ,
    source_updated_at TIMESTAMPTZ,
    search_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    detail_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_strategy_source_metadata_provider_updated
    ON strategy_source_metadata(provider, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_strategy_source_metadata_external
    ON strategy_source_metadata(provider, external_id);
