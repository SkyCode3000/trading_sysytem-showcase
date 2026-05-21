CREATE TABLE IF NOT EXISTS paper_market_stream_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    sequence BIGINT NOT NULL,
    previous_sequence BIGINT,
    kind TEXT NOT NULL,
    price DOUBLE PRECISION,
    volume DOUBLE PRECISION,
    high DOUBLE PRECISION,
    low DOUBLE PRECISION,
    close DOUBLE PRECISION,
    book JSONB,
    timestamp TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(user_id, symbol, sequence)
);

CREATE INDEX IF NOT EXISTS idx_paper_market_stream_events_user_symbol_sequence
    ON paper_market_stream_events(user_id, symbol, sequence);

CREATE TABLE IF NOT EXISTS paper_market_replay_gaps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    expected_sequence BIGINT NOT NULL,
    actual_sequence BIGINT NOT NULL,
    previous_sequence BIGINT,
    timestamp TIMESTAMPTZ NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(user_id, symbol, actual_sequence, reason)
);

CREATE INDEX IF NOT EXISTS idx_paper_market_replay_gaps_user_symbol_sequence
    ON paper_market_replay_gaps(user_id, symbol, actual_sequence);
