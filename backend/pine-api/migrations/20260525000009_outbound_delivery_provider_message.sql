ALTER TABLE outbound_delivery_events
    ADD COLUMN IF NOT EXISTS provider_message_id TEXT;

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_provider_message
    ON outbound_delivery_events(channel, destination_ref, provider_message_id)
    WHERE provider_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_source_provider_message
    ON outbound_delivery_events(user_id, channel, source_kind, source_id, created_at DESC)
    WHERE provider_message_id IS NOT NULL;
