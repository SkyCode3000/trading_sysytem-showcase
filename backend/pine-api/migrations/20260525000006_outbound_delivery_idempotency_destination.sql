DROP INDEX IF EXISTS idx_outbound_delivery_events_idempotency;

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_idempotency
    ON outbound_delivery_events(user_id, channel, destination_ref, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
