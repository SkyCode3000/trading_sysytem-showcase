DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'ohlcv'
          AND c.relkind <> 'p'
    ) THEN
        ALTER TABLE ohlcv RENAME TO ohlcv_legacy;
        CREATE TABLE ohlcv (
            symbol TEXT NOT NULL,
            timeframe TEXT NOT NULL,
            time BIGINT NOT NULL,
            open DOUBLE PRECISION NOT NULL,
            high DOUBLE PRECISION NOT NULL,
            low DOUBLE PRECISION NOT NULL,
            close DOUBLE PRECISION NOT NULL,
            volume DOUBLE PRECISION NOT NULL,
            PRIMARY KEY (symbol, timeframe, time)
        ) PARTITION BY RANGE (time);
        CREATE TABLE ohlcv_default PARTITION OF ohlcv DEFAULT;
        CREATE INDEX IF NOT EXISTS idx_ohlcv_symbol_time ON ohlcv(symbol, timeframe, time DESC);
        INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume)
        SELECT symbol, timeframe, time, open, high, low, close, volume
        FROM ohlcv_legacy;
        DROP TABLE ohlcv_legacy;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'ohlcv'
          AND c.relkind = 'p'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = 'ohlcv_default'
        ) THEN
            EXECUTE 'CREATE TABLE ohlcv_default PARTITION OF ohlcv DEFAULT';
        END IF;
        CREATE INDEX IF NOT EXISTS idx_ohlcv_symbol_time ON ohlcv(symbol, timeframe, time DESC);
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'ticks'
          AND c.relkind <> 'p'
    ) THEN
        ALTER TABLE ticks RENAME TO ticks_legacy;
        CREATE TABLE ticks (
            symbol TEXT NOT NULL,
            time BIGINT NOT NULL,
            price DOUBLE PRECISION NOT NULL,
            volume DOUBLE PRECISION NOT NULL,
            PRIMARY KEY (symbol, time)
        ) PARTITION BY RANGE (time);
        CREATE TABLE ticks_default PARTITION OF ticks DEFAULT;
        CREATE INDEX IF NOT EXISTS idx_ticks_symbol_time ON ticks(symbol, time DESC);
        INSERT INTO ticks (symbol, time, price, volume)
        SELECT symbol, time, price, volume
        FROM ticks_legacy;
        DROP TABLE ticks_legacy;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'ticks'
          AND c.relkind = 'p'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = 'ticks_default'
        ) THEN
            EXECUTE 'CREATE TABLE ticks_default PARTITION OF ticks DEFAULT';
        END IF;
        CREATE INDEX IF NOT EXISTS idx_ticks_symbol_time ON ticks(symbol, time DESC);
    END IF;
END $$;

CREATE OR REPLACE FUNCTION ensure_ohlcv_partitions(
    retention_days INTEGER,
    lookahead_months INTEGER
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    start_ts TIMESTAMP;
    end_ts TIMESTAMP;
    current_ts TIMESTAMP;
    next_ts TIMESTAMP;
    start_ms BIGINT;
    end_ms BIGINT;
    part_name TEXT;
BEGIN
    utc_now := timezone('UTC', now());
    start_ts := date_trunc('month', utc_now - (retention_days || ' days')::interval);
    end_ts := date_trunc('month', utc_now + (lookahead_months || ' months')::interval);
    current_ts := start_ts;
    WHILE current_ts <= end_ts LOOP
        next_ts := current_ts + interval '1 month';
        start_ms := (extract(epoch from current_ts) * 1000)::bigint;
        end_ms := (extract(epoch from next_ts) * 1000)::bigint;
        part_name := format('ohlcv_%s', to_char(current_ts, 'YYYY_MM'));
        IF NOT EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = part_name
        ) THEN
            EXECUTE format(
                'CREATE TABLE %I PARTITION OF ohlcv FOR VALUES FROM (%s) TO (%s)',
                part_name,
                start_ms,
                end_ms
            );
        END IF;
        current_ts := next_ts;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION ensure_ticks_partitions(
    retention_days INTEGER,
    lookahead_days INTEGER
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    start_ts TIMESTAMP;
    end_ts TIMESTAMP;
    current_ts TIMESTAMP;
    next_ts TIMESTAMP;
    start_ms BIGINT;
    end_ms BIGINT;
    part_name TEXT;
BEGIN
    utc_now := timezone('UTC', now());
    start_ts := date_trunc('day', utc_now - (retention_days || ' days')::interval);
    end_ts := date_trunc('day', utc_now + (lookahead_days || ' days')::interval);
    current_ts := start_ts;
    WHILE current_ts <= end_ts LOOP
        next_ts := current_ts + interval '1 day';
        start_ms := (extract(epoch from current_ts) * 1000)::bigint;
        end_ms := (extract(epoch from next_ts) * 1000)::bigint;
        part_name := format('ticks_%s', to_char(current_ts, 'YYYY_MM_DD'));
        IF NOT EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = part_name
        ) THEN
            EXECUTE format(
                'CREATE TABLE %I PARTITION OF ticks FOR VALUES FROM (%s) TO (%s)',
                part_name,
                start_ms,
                end_ms
            );
        END IF;
        current_ts := next_ts;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION prune_ohlcv_partitions(
    retention_days INTEGER
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    keep_from DATE;
    part RECORD;
    part_start DATE;
    part_end DATE;
BEGIN
    utc_now := timezone('UTC', now());
    keep_from := date_trunc('month', utc_now - (retention_days || ' days')::interval)::date;
    FOR part IN
        SELECT c.relname AS name
        FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        WHERE p.relname = 'ohlcv'
    LOOP
        IF part.name = 'ohlcv_default' THEN
            CONTINUE;
        END IF;
        IF part.name ~ '^ohlcv_[0-9]{4}_[0-9]{2}$' THEN
            part_start := to_date(substring(part.name from '[0-9]{4}_[0-9]{2}'), 'YYYY_MM');
            part_end := (part_start + interval '1 month')::date;
            IF part_end <= keep_from THEN
                EXECUTE format('DROP TABLE IF EXISTS %I', part.name);
            END IF;
        END IF;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION prune_ticks_partitions(
    retention_days INTEGER
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    keep_from DATE;
    part RECORD;
    part_start DATE;
    part_end DATE;
BEGIN
    utc_now := timezone('UTC', now());
    keep_from := date_trunc('day', utc_now - (retention_days || ' days')::interval)::date;
    FOR part IN
        SELECT c.relname AS name
        FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        WHERE p.relname = 'ticks'
    LOOP
        IF part.name = 'ticks_default' THEN
            CONTINUE;
        END IF;
        IF part.name ~ '^ticks_[0-9]{4}_[0-9]{2}_[0-9]{2}$' THEN
            part_start := to_date(substring(part.name from '[0-9]{4}_[0-9]{2}_[0-9]{2}'), 'YYYY_MM_DD');
            part_end := (part_start + interval '1 day')::date;
            IF part_end <= keep_from THEN
                EXECUTE format('DROP TABLE IF EXISTS %I', part.name);
            END IF;
        END IF;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION run_partition_maintenance(
    ohlcv_retention_days INTEGER,
    ticks_retention_days INTEGER,
    ohlcv_lookahead_months INTEGER,
    ticks_lookahead_days INTEGER
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    current_ts TIMESTAMP;
    end_ts TIMESTAMP;
    next_ts TIMESTAMP;
    start_ms BIGINT;
    end_ms BIGINT;
    ohlcv_keep_from TIMESTAMP;
    ticks_keep_from TIMESTAMP;
BEGIN
    utc_now := timezone('UTC', now());
    PERFORM ensure_ohlcv_partitions(ohlcv_retention_days, ohlcv_lookahead_months);
    PERFORM ensure_ticks_partitions(ticks_retention_days, ticks_lookahead_days);

    ohlcv_keep_from := date_trunc('month', utc_now - (ohlcv_retention_days || ' days')::interval);
    current_ts := ohlcv_keep_from;
    end_ts := date_trunc('month', utc_now + (ohlcv_lookahead_months || ' months')::interval);
    WHILE current_ts <= end_ts LOOP
        next_ts := current_ts + interval '1 month';
        start_ms := (extract(epoch from current_ts) * 1000)::bigint;
        end_ms := (extract(epoch from next_ts) * 1000)::bigint;
        EXECUTE format(
            'INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume)
             SELECT symbol, timeframe, time, open, high, low, close, volume
             FROM ohlcv_default
             WHERE time >= %s AND time < %s
             ON CONFLICT DO NOTHING',
            start_ms,
            end_ms
        );
        EXECUTE format(
            'DELETE FROM ohlcv_default WHERE time >= %s AND time < %s',
            start_ms,
            end_ms
        );
        current_ts := next_ts;
    END LOOP;
    EXECUTE format(
        'DELETE FROM ohlcv_default WHERE time < %s',
        (extract(epoch from ohlcv_keep_from) * 1000)::bigint
    );

    ticks_keep_from := date_trunc('day', utc_now - (ticks_retention_days || ' days')::interval);
    current_ts := ticks_keep_from;
    end_ts := date_trunc('day', utc_now + (ticks_lookahead_days || ' days')::interval);
    WHILE current_ts <= end_ts LOOP
        next_ts := current_ts + interval '1 day';
        start_ms := (extract(epoch from current_ts) * 1000)::bigint;
        end_ms := (extract(epoch from next_ts) * 1000)::bigint;
        EXECUTE format(
            'INSERT INTO ticks (symbol, time, price, volume)
             SELECT symbol, time, price, volume
             FROM ticks_default
             WHERE time >= %s AND time < %s
             ON CONFLICT DO NOTHING',
            start_ms,
            end_ms
        );
        EXECUTE format(
            'DELETE FROM ticks_default WHERE time >= %s AND time < %s',
            start_ms,
            end_ms
        );
        current_ts := next_ts;
    END LOOP;
    EXECUTE format(
        'DELETE FROM ticks_default WHERE time < %s',
        (extract(epoch from ticks_keep_from) * 1000)::bigint
    );

    PERFORM prune_ohlcv_partitions(ohlcv_retention_days);
    PERFORM prune_ticks_partitions(ticks_retention_days);
END $$;
