CREATE TABLE IF NOT EXISTS delivery_destinations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    destination_type TEXT NOT NULL,
    destination_ref TEXT NOT NULL,
    label TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    is_default BOOLEAN NOT NULL DEFAULT false,
    severity_min TEXT NOT NULL DEFAULT 'info',
    quiet_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
    mode TEXT NOT NULL DEFAULT 'live',
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT delivery_destinations_channel_check
        CHECK (channel IN ('telegram', 'webhook', 'email', 'discord', 'slack')),
    CONSTRAINT delivery_destinations_type_check
        CHECK (destination_type IN ('owner_chat', 'private_group', 'channel', 'vip_room', 'sandbox', 'webhook')),
    CONSTRAINT delivery_destinations_severity_check
        CHECK (severity_min IN ('debug', 'info', 'warning', 'error', 'critical')),
    CONSTRAINT delivery_destinations_mode_check
        CHECK (mode IN ('live', 'paper', 'test', 'muted'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_destinations_unique_ref
    ON delivery_destinations(user_id, channel, destination_ref);

CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_destinations_default
    ON delivery_destinations(user_id, channel)
    WHERE is_default = true;

CREATE INDEX IF NOT EXISTS idx_delivery_destinations_user_channel
    ON delivery_destinations(user_id, channel, is_enabled, created_at DESC);

WITH legacy_telegram AS (
    SELECT
        user_id,
        COALESCE(
            NULLIF(btrim(settings #>> '{notifications,channels,telegram_chat_id}'), ''),
            NULLIF(btrim(settings #>> '{notifications,telegram_chat_id}'), '')
        ) AS chat_id
    FROM user_profiles
)
INSERT INTO delivery_destinations (
    id,
    user_id,
    channel,
    destination_type,
    destination_ref,
    label,
    is_enabled,
    is_default,
    severity_min,
    quiet_hours,
    mode,
    settings
)
SELECT
    uuid_generate_v4(),
    user_id,
    'telegram',
    'owner_chat',
    chat_id,
    'Legacy Telegram chat',
    true,
    true,
    'info',
    '{}'::jsonb,
    'live',
    '{"legacy": true}'::jsonb
FROM legacy_telegram
WHERE chat_id IS NOT NULL
ON CONFLICT DO NOTHING;
