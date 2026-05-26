CREATE TABLE IF NOT EXISTS telegram_control_contexts (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chat_id TEXT NOT NULL,
    last_command TEXT,
    last_message_id BIGINT,
    last_strategy_id UUID,
    last_bot_id UUID,
    last_ops_job_id UUID,
    locale TEXT,
    expires_at TIMESTAMPTZ,
    last_result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, chat_id)
);

CREATE INDEX IF NOT EXISTS idx_telegram_control_contexts_updated
    ON telegram_control_contexts(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_telegram_control_contexts_expires
    ON telegram_control_contexts(expires_at)
    WHERE expires_at IS NOT NULL;
