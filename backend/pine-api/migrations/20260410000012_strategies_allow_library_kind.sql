ALTER TABLE strategies
    DROP CONSTRAINT IF EXISTS strategies_kind_check;

ALTER TABLE strategies
    ADD CONSTRAINT strategies_kind_check
    CHECK (kind = ANY (ARRAY['indicator'::text, 'strategy'::text, 'library'::text]));
