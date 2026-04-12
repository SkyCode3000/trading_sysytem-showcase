UPDATE script_engine_status es
SET
    engine_debug_required = FALSE,
    last_failure_at = NULL,
    last_failure_stage = NULL,
    last_failure_error = NULL,
    updated_at = now()
WHERE es.last_status = 'completed'
  AND es.engine_debug_required
  AND (
      COALESCE(es.last_message, '') LIKE '%native codegen supports strategy programs only%'
      OR COALESCE(es.last_failure_error, '') LIKE '%native codegen supports strategy programs only%'
  )
  AND EXISTS (
      SELECT 1
      FROM scripts s
      WHERE s.id = es.script_id
        AND s.kind <> 'strategy'
  );
