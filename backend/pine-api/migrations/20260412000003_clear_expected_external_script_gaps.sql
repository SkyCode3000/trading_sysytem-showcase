UPDATE script_engine_status
SET
    engine_debug_required = false,
    last_failure_stage = NULL,
    last_failure_error = NULL,
    updated_at = now()
WHERE last_status = 'failed'
  AND engine_debug_required = true
  AND (
    COALESCE(last_error, '') LIKE '%Library source not found%'
    OR COALESCE(last_message, '') LIKE '%Library source not found%'
    OR COALESCE(last_error, '') LIKE '%Unsupported TradingView legacy earnings field `updatetime`%'
    OR COALESCE(last_message, '') LIKE '%Unsupported TradingView legacy earnings field `updatetime`%'
    OR COALESCE(last_error, '') LIKE '%Undefined symbol: updatetime%'
    OR COALESCE(last_message, '') LIKE '%Undefined symbol: updatetime%'
  );
