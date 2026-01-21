DO $$
DECLARE
    pk_name TEXT;
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'ticks'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'ticks'
              AND column_name = 'agg_id'
        ) THEN
            ALTER TABLE ticks ADD COLUMN agg_id BIGINT;
        END IF;

        UPDATE ticks SET agg_id = time WHERE agg_id IS NULL;
        ALTER TABLE ticks ALTER COLUMN agg_id SET NOT NULL;

        SELECT c.conname
        INTO pk_name
        FROM pg_constraint c
        JOIN pg_class t ON c.conrelid = t.oid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'ticks'
          AND c.contype = 'p'
        LIMIT 1;

        IF pk_name IS NOT NULL THEN
            EXECUTE format('ALTER TABLE ticks DROP CONSTRAINT %I', pk_name);
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON c.conrelid = t.oid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'ticks'
              AND c.contype = 'p'
        ) THEN
            ALTER TABLE ticks ADD PRIMARY KEY (symbol, time, agg_id);
        END IF;
    END IF;
END $$;
