UPDATE script_engine_status
SET
    performance_status = 'warning',
    performance_message = CASE
        WHEN performance_message IS NULL OR performance_message = '' THEN
            'Best GPU runtime is slower than CPU on captured bars.'
        ELSE performance_message
    END
WHERE performance_status = 'mismatch'
  AND performance_target = 'Best GPU runtime <= CPU runtime';
