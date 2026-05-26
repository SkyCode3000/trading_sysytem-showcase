CREATE TABLE IF NOT EXISTS telegram_control_inbound_events (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    chat_id TEXT,
    update_id BIGINT NOT NULL,
    message_id BIGINT,
    event_kind TEXT NOT NULL,
    status TEXT NOT NULL,
    text_preview TEXT,
    payload_preview JSONB NOT NULL DEFAULT '{}'::jsonb,
    command_preview JSONB,
    ai_preview JSONB,
    voice_preview JSONB,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_telegram_control_inbound_chat_update
    ON telegram_control_inbound_events(chat_id, update_id)
    WHERE chat_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_telegram_control_inbound_user_created
    ON telegram_control_inbound_events(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_telegram_control_inbound_status_created
    ON telegram_control_inbound_events(status, created_at DESC);

CREATE TABLE IF NOT EXISTS telegram_control_rate_limits (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    chat_id TEXT NOT NULL,
    bucket TEXT NOT NULL,
    window_started_at TIMESTAMPTZ NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, chat_id, bucket)
);

CREATE INDEX IF NOT EXISTS idx_telegram_control_rate_limits_updated
    ON telegram_control_rate_limits(updated_at DESC);
