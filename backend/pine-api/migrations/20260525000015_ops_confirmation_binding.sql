ALTER TABLE ops_confirmations
    ADD COLUMN IF NOT EXISTS chat_id TEXT,
    ADD COLUMN IF NOT EXISTS params_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_ops_confirmations_pending_chat
    ON ops_confirmations (user_id, surface, chat_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_ops_confirmations_pending_params
    ON ops_confirmations (user_id, request_id, params_hash, status, expires_at);
