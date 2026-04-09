CREATE TABLE IF NOT EXISTS tradingview_ignored_attempts (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    external_id TEXT NOT NULL,
    remote_name TEXT NOT NULL,
    detail_url TEXT NOT NULL,
    script_type TEXT,
    author_username TEXT,
    status_code INTEGER,
    reason TEXT NOT NULL,
    last_session_id TEXT,
    last_cycle_index BIGINT,
    last_feed_script_type TEXT,
    last_sort TEXT,
    last_page INTEGER,
    occurrence_count BIGINT NOT NULL DEFAULT 1,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, provider, external_id)
);

CREATE INDEX IF NOT EXISTS idx_tradingview_ignored_attempts_last_seen
    ON tradingview_ignored_attempts(user_id, provider, last_seen_at DESC);
