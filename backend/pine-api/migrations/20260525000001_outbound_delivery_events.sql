CREATE TABLE IF NOT EXISTS outbound_delivery_events (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    destination_kind TEXT NOT NULL,
    destination_ref TEXT NOT NULL,
    event_kind TEXT NOT NULL,
    source_kind TEXT,
    source_id TEXT,
    correlation_id TEXT,
    idempotency_key TEXT,
    payload_hash TEXT NOT NULL,
    payload_preview JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    provider_status INTEGER,
    provider_response JSONB,
    error_message TEXT,
    latency_ms BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_user_created
    ON outbound_delivery_events(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_channel_status
    ON outbound_delivery_events(channel, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_source
    ON outbound_delivery_events(source_kind, source_id, created_at DESC)
    WHERE source_kind IS NOT NULL AND source_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_correlation
    ON outbound_delivery_events(correlation_id)
    WHERE correlation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_idempotency
    ON outbound_delivery_events(user_id, channel, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
