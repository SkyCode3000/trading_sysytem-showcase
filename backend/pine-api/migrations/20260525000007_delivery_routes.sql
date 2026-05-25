CREATE TABLE IF NOT EXISTS delivery_routes (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    event_kind TEXT NOT NULL,
    destination_id UUID REFERENCES delivery_destinations(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    severity_min TEXT NOT NULL DEFAULT 'info',
    dedupe_window_seconds INTEGER NOT NULL DEFAULT 300,
    group_key TEXT NOT NULL DEFAULT 'source',
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT delivery_routes_channel_check
        CHECK (channel IN ('telegram', 'webhook', 'email', 'discord', 'slack')),
    CONSTRAINT delivery_routes_event_kind_check
        CHECK (event_kind IN ('signal', 'bot_lifecycle', 'bot_error', 'optimizer', 'health', 'manual_test')),
    CONSTRAINT delivery_routes_severity_check
        CHECK (severity_min IN ('debug', 'info', 'warning', 'error', 'critical')),
    CONSTRAINT delivery_routes_group_key_check
        CHECK (group_key IN ('source', 'event_kind', 'dedupe_key')),
    CONSTRAINT delivery_routes_dedupe_window_check
        CHECK (dedupe_window_seconds BETWEEN 0 AND 86400)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_routes_unique
    ON delivery_routes(user_id, channel, event_kind, COALESCE(destination_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS idx_delivery_routes_user_channel_event
    ON delivery_routes(user_id, channel, event_kind, is_enabled);
