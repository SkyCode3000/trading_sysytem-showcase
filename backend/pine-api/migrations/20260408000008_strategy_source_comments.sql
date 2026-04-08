CREATE TABLE IF NOT EXISTS strategy_source_comments (
    strategy_id UUID NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('tradingview')),
    comment_id BIGINT NOT NULL,
    parent_comment_id BIGINT,
    root_comment_id BIGINT NOT NULL,
    depth INTEGER NOT NULL DEFAULT 0,
    body_text TEXT NOT NULL,
    body_ast JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_created_at TIMESTAMPTZ NOT NULL,
    editable_until TIMESTAMPTZ,
    likes_count BIGINT,
    user_vote INTEGER,
    author_external_id BIGINT,
    author_username TEXT,
    author_avatar_url TEXT,
    author_badges JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    spam_status JSONB,
    platform TEXT,
    platform_link_url TEXT,
    platform_link_text TEXT,
    sort_index INTEGER NOT NULL DEFAULT 0,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (strategy_id, provider, comment_id)
);

CREATE INDEX IF NOT EXISTS idx_strategy_source_comments_strategy_provider_sort
    ON strategy_source_comments(strategy_id, provider, sort_index, source_created_at);

CREATE INDEX IF NOT EXISTS idx_strategy_source_comments_root
    ON strategy_source_comments(strategy_id, provider, root_comment_id, parent_comment_id);
