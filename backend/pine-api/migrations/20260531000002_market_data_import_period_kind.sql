ALTER TABLE market_data_imports
    ADD COLUMN IF NOT EXISTS period_kind TEXT NOT NULL DEFAULT 'monthly';

DO $$
DECLARE
    existing_constraint TEXT;
BEGIN
    SELECT constraint_name
    INTO existing_constraint
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'market_data_imports'
      AND constraint_type = 'UNIQUE'
      AND constraint_name LIKE 'market_data_imports_source_market_type_data_kind_symbol%'
    LIMIT 1;

    IF existing_constraint IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.market_data_imports DROP CONSTRAINT %I', existing_constraint);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_market_data_imports_period
    ON market_data_imports(source, market_type, data_kind, period_kind, symbol, timeframe, period_start);
