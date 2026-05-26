CREATE TABLE IF NOT EXISTS telegram_bot_link_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    chat_id TEXT,
    update_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_telegram_bot_link_sessions_user_created
    ON telegram_bot_link_sessions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_telegram_bot_link_sessions_status_expires
    ON telegram_bot_link_sessions(status, expires_at);
