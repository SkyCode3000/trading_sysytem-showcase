WITH performance_probe AS (
    SELECT
        script_id,
        cpu_runtime_ms,
        gpu_exact_runtime_ms,
        gpu_fast_runtime_ms,
        CASE
            WHEN gpu_fast_runtime_ms IS NOT NULL
                 AND gpu_fast_runtime_ms > 0
                 AND (
                     gpu_exact_runtime_ms IS NULL
                     OR gpu_exact_runtime_ms <= 0
                     OR gpu_fast_runtime_ms <= gpu_exact_runtime_ms
                 )
            THEN 'GPU fast'
            WHEN gpu_exact_runtime_ms IS NOT NULL
                 AND gpu_exact_runtime_ms > 0
            THEN 'GPU exact'
            ELSE NULL
        END AS best_gpu_engine,
        CASE
            WHEN gpu_fast_runtime_ms IS NOT NULL
                 AND gpu_fast_runtime_ms > 0
                 AND (
                     gpu_exact_runtime_ms IS NULL
                     OR gpu_exact_runtime_ms <= 0
                     OR gpu_fast_runtime_ms <= gpu_exact_runtime_ms
                 )
            THEN gpu_fast_runtime_ms
            WHEN gpu_exact_runtime_ms IS NOT NULL
                 AND gpu_exact_runtime_ms > 0
            THEN gpu_exact_runtime_ms
            ELSE NULL
        END AS best_gpu_runtime_ms
    FROM script_engine_status
    WHERE performance_status IS NOT NULL
),
classified AS (
    SELECT
        *,
        CASE
            WHEN cpu_runtime_ms IS NULL OR cpu_runtime_ms <= 0 THEN 'not_run'
            WHEN best_gpu_runtime_ms IS NULL THEN 'warning'
            WHEN best_gpu_runtime_ms <= cpu_runtime_ms THEN 'matched'
            WHEN cpu_runtime_ms < 25.0 THEN 'not_comparable'
            WHEN best_gpu_runtime_ms <= cpu_runtime_ms * 1.25 THEN 'warning'
            ELSE 'mismatch'
        END AS next_status,
        CASE
            WHEN best_gpu_runtime_ms IS NULL OR cpu_runtime_ms IS NULL OR cpu_runtime_ms <= 0
            THEN NULL
            ELSE cpu_runtime_ms / GREATEST(best_gpu_runtime_ms, 0.000001)
        END AS best_speedup
    FROM performance_probe
)
UPDATE script_engine_status AS es
SET
    performance_status = classified.next_status,
    performance_summary = CASE
        WHEN classified.cpu_runtime_ms IS NULL OR classified.cpu_runtime_ms <= 0 THEN
            'Performance probe not available.'
        WHEN classified.best_gpu_runtime_ms IS NULL THEN
            'CPU '
            || round(classified.cpu_runtime_ms::numeric, 2)::text
            || ' ms | GPU n/a'
        ELSE
            'CPU '
            || round(classified.cpu_runtime_ms::numeric, 2)::text
            || ' ms | GPU exact '
            || COALESCE(round(classified.gpu_exact_runtime_ms::numeric, 2)::text || ' ms', 'n/a')
            || ' | GPU fast '
            || COALESCE(round(classified.gpu_fast_runtime_ms::numeric, 2)::text || ' ms', 'n/a')
            || ' | best '
            || classified.best_gpu_engine
            || ' '
            || round(classified.best_speedup::numeric, 2)::text
            || 'x'
    END,
    performance_message = CASE
        WHEN classified.cpu_runtime_ms IS NULL OR classified.cpu_runtime_ms <= 0 THEN
            'CPU runtime is unavailable for this TradingView compare run.'
        WHEN classified.best_gpu_runtime_ms IS NULL THEN
            'CPU runtime measured, but GPU runtime is unavailable.'
        WHEN classified.best_gpu_runtime_ms <= classified.cpu_runtime_ms THEN
            classified.best_gpu_engine
            || ' is '
            || round(classified.best_speedup::numeric, 2)::text
            || 'x as fast as CPU on captured bars.'
        WHEN classified.cpu_runtime_ms < 25.0 THEN
            'CPU runtime is below 25 ms, so GPU launch overhead dominates this tiny workload ('
            || round(classified.best_speedup::numeric, 2)::text
            || 'x).'
        WHEN classified.best_gpu_runtime_ms <= classified.cpu_runtime_ms * 1.25 THEN
            classified.best_gpu_engine
            || ' is slightly slower than CPU ('
            || round(classified.best_speedup::numeric, 2)::text
            || 'x speedup).'
        ELSE
            classified.best_gpu_engine
            || ' is meaningfully slower than CPU ('
            || round(classified.best_speedup::numeric, 2)::text
            || 'x speedup).'
    END,
    performance_target = 'Best GPU runtime <= CPU runtime'
FROM classified
WHERE es.script_id = classified.script_id
  AND (
      es.performance_status IS DISTINCT FROM classified.next_status
      OR es.performance_target IS DISTINCT FROM 'Best GPU runtime <= CPU runtime'
      OR es.performance_summary IS DISTINCT FROM CASE
          WHEN classified.cpu_runtime_ms IS NULL OR classified.cpu_runtime_ms <= 0 THEN
              'Performance probe not available.'
          WHEN classified.best_gpu_runtime_ms IS NULL THEN
              'CPU '
              || round(classified.cpu_runtime_ms::numeric, 2)::text
              || ' ms | GPU n/a'
          ELSE
              'CPU '
              || round(classified.cpu_runtime_ms::numeric, 2)::text
              || ' ms | GPU exact '
              || COALESCE(round(classified.gpu_exact_runtime_ms::numeric, 2)::text || ' ms', 'n/a')
              || ' | GPU fast '
              || COALESCE(round(classified.gpu_fast_runtime_ms::numeric, 2)::text || ' ms', 'n/a')
              || ' | best '
              || classified.best_gpu_engine
              || ' '
              || round(classified.best_speedup::numeric, 2)::text
              || 'x'
      END
  );
