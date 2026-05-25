CREATE TABLE IF NOT EXISTS telegram_message_templates (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    template_kind TEXT NOT NULL DEFAULT 'signal_card',
    body TEXT NOT NULL,
    parse_mode TEXT NOT NULL DEFAULT 'plain',
    buttons JSONB NOT NULL DEFAULT '[]'::jsonb,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT telegram_message_templates_kind_check
        CHECK (template_kind IN ('signal_card', 'bot_status', 'optimizer', 'manual_test')),
    CONSTRAINT telegram_message_templates_parse_mode_check
        CHECK (parse_mode IN ('plain', 'markdown', 'html'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_telegram_message_templates_user_name_kind
    ON telegram_message_templates(user_id, template_kind, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS idx_telegram_message_templates_default
    ON telegram_message_templates(user_id, template_kind)
    WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_telegram_message_templates_user_kind
    ON telegram_message_templates(user_id, template_kind, is_enabled, created_at DESC);
