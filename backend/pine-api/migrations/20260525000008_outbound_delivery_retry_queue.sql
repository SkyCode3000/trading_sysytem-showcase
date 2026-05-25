ALTER TABLE outbound_delivery_events
    ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS retryable BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS canceled_at TIMESTAMPTZ;

UPDATE outbound_delivery_events
SET payload = payload_preview
WHERE payload = '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_outbound_delivery_events_retry_due
    ON outbound_delivery_events(status, next_attempt_at, created_at)
    WHERE status = 'retrying' AND next_attempt_at IS NOT NULL;
