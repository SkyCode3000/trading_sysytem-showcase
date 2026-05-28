ALTER TABLE telegram_control_contexts
    ADD COLUMN IF NOT EXISTS active_message_id BIGINT,
    ADD COLUMN IF NOT EXISTS active_screen TEXT,
    ADD COLUMN IF NOT EXISTS active_entity_type TEXT,
    ADD COLUMN IF NOT EXISTS active_script_id UUID,
    ADD COLUMN IF NOT EXISTS active_bot_id UUID,
    ADD COLUMN IF NOT EXISTS active_symbol TEXT,
    ADD COLUMN IF NOT EXISTS active_timeframe TEXT,
    ADD COLUMN IF NOT EXISTS active_page BIGINT,
    ADD COLUMN IF NOT EXISTS active_view TEXT,
    ADD COLUMN IF NOT EXISTS active_route_version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_control_message_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reply_keyboard_version TEXT,
    ADD COLUMN IF NOT EXISTS pending_input JSONB,
    ADD COLUMN IF NOT EXISTS pending_input_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_telegram_control_contexts_active_route
    ON telegram_control_contexts(user_id, chat_id, active_screen, active_route_version);

CREATE INDEX IF NOT EXISTS idx_telegram_control_contexts_pending_input_expires
    ON telegram_control_contexts(pending_input_expires_at)
    WHERE pending_input_expires_at IS NOT NULL;
