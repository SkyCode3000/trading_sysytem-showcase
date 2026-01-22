CREATE SCHEMA IF NOT EXISTS archive;

CREATE OR REPLACE FUNCTION archive_ohlcv_partitions(
    retention_days INTEGER,
    archive_schema TEXT
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    keep_from DATE;
    part RECORD;
    part_start DATE;
    part_end DATE;
    target_schema TEXT;
BEGIN
    target_schema := NULLIF(archive_schema, '');
    IF target_schema IS NULL THEN
        target_schema := 'archive';
    END IF;
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', target_schema);

    utc_now := timezone('UTC', now());
    keep_from := date_trunc('month', utc_now - (retention_days || ' days')::interval)::date;

    FOR part IN
        SELECT n.nspname AS schema, c.relname AS name
        FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE p.relname = 'ohlcv'
    LOOP
        IF part.name = 'ohlcv_default' THEN
            CONTINUE;
        END IF;
        IF part.name ~ '^ohlcv_[0-9]{4}_[0-9]{2}$' THEN
            part_start := to_date(substring(part.name from '[0-9]{4}_[0-9]{2}'), 'YYYY_MM');
            part_end := (part_start + interval '1 month')::date;
            IF part_end <= keep_from THEN
                EXECUTE format('ALTER TABLE ohlcv DETACH PARTITION %I.%I', part.schema, part.name);
                EXECUTE format('ALTER TABLE %I.%I SET SCHEMA %I', part.schema, part.name, target_schema);
            END IF;
        END IF;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION archive_ticks_partitions(
    retention_days INTEGER,
    archive_schema TEXT
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    utc_now TIMESTAMP;
    keep_from DATE;
    part RECORD;
    part_start DATE;
    part_end DATE;
    target_schema TEXT;
BEGIN
    target_schema := NULLIF(archive_schema, '');
    IF target_schema IS NULL THEN
        target_schema := 'archive';
    END IF;
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', target_schema);

    utc_now := timezone('UTC', now());
    keep_from := date_trunc('day', utc_now - (retention_days || ' days')::interval)::date;

    FOR part IN
        SELECT n.nspname AS schema, c.relname AS name
        FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE p.relname = 'ticks'
    LOOP
        IF part.name = 'ticks_default' THEN
            CONTINUE;
        END IF;
        IF part.name ~ '^ticks_[0-9]{4}_[0-9]{2}_[0-9]{2}$' THEN
            part_start := to_date(substring(part.name from '[0-9]{4}_[0-9]{2}_[0-9]{2}'), 'YYYY_MM_DD');
            part_end := (part_start + interval '1 day')::date;
            IF part_end <= keep_from THEN
                EXECUTE format('ALTER TABLE ticks DETACH PARTITION %I.%I', part.schema, part.name);
                EXECUTE format('ALTER TABLE %I.%I SET SCHEMA %I', part.schema, part.name, target_schema);
            END IF;
        END IF;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION run_partition_maintenance(
    ohlcv_retention_days INTEGER,
    ticks_retention_days INTEGER,
    ohlcv_lookahead_months INTEGER,
    ticks_lookahead_days INTEGER,
    archive_enabled BOOLEAN,
    archive_schema TEXT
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
            'INSERT INTO ticks (symbol, time, price, volume, agg_id)
             SELECT symbol, time, price, volume, agg_id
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

    IF archive_enabled THEN
        PERFORM archive_ohlcv_partitions(ohlcv_retention_days, archive_schema);
        PERFORM archive_ticks_partitions(ticks_retention_days, archive_schema);
    ELSE
        PERFORM prune_ohlcv_partitions(ohlcv_retention_days);
        PERFORM prune_ticks_partitions(ticks_retention_days);
    END IF;
END $$;
