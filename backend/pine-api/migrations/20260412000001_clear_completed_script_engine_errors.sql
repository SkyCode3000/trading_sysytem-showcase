UPDATE script_engine_status
SET
    last_error = NULL,
    last_failure_at = NULL,
    last_failure_stage = NULL,
    last_failure_error = NULL,
    updated_at = now()
WHERE last_status = 'completed'
  AND NOT engine_debug_required
  AND (
      last_error IS NOT NULL
      OR last_failure_at IS NOT NULL
      OR last_failure_stage IS NOT NULL
      OR last_failure_error IS NOT NULL
  );
