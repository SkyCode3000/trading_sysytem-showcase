-- TradingView uses script_type='study' for public indicators. Earlier imports
-- treated unknown script_type values as strategies, so collected indicators
-- were stored locally as kind='strategy'. Keep the raw provider value in
-- strategy_source_metadata, but fix the local script kind for existing rows.

UPDATE strategies s
SET
    kind = 'indicator',
    updated_at = now()
FROM strategy_source_metadata m
WHERE m.strategy_id = s.id
  AND m.provider = 'tradingview'
  AND lower(COALESCE(m.script_type, '')) IN ('study', 'studies', 'indicator', 'indicators')
  AND s.kind <> 'indicator';
