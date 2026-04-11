DO $$
DECLARE
    target_table text;
    old_constraint text;
    new_constraint text;
    target_table_regclass regclass;
BEGIN
    IF to_regclass('public.strategies') IS NOT NULL AND to_regclass('public.scripts') IS NULL THEN
        ALTER TABLE public.strategies RENAME TO scripts;
    END IF;

    IF to_regclass('public.strategy_versions') IS NOT NULL AND to_regclass('public.script_versions') IS NULL THEN
        ALTER TABLE public.strategy_versions RENAME TO script_versions;
    END IF;

    IF to_regclass('public.strategy_source_metadata') IS NOT NULL AND to_regclass('public.script_source_metadata') IS NULL THEN
        ALTER TABLE public.strategy_source_metadata RENAME TO script_source_metadata;
    END IF;

    IF to_regclass('public.strategy_source_comments') IS NOT NULL AND to_regclass('public.script_source_comments') IS NULL THEN
        ALTER TABLE public.strategy_source_comments RENAME TO script_source_comments;
    END IF;

    IF to_regclass('public.strategy_engine_status') IS NOT NULL AND to_regclass('public.script_engine_status') IS NULL THEN
        ALTER TABLE public.strategy_engine_status RENAME TO script_engine_status;
    END IF;

    FOR target_table IN
        SELECT *
        FROM (VALUES
            ('script_versions'),
            ('bots'),
            ('optimizer_grid_presets'),
            ('optimizer_schedules'),
            ('script_source_metadata'),
            ('script_source_comments'),
            ('script_engine_status')
        ) AS tables(table_name)
    LOOP
        IF to_regclass(format('public.%I', target_table)) IS NOT NULL
            AND EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = target_table
                  AND column_name = 'strategy_id'
            )
            AND NOT EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = target_table
                  AND column_name = 'script_id'
            )
        THEN
            EXECUTE format('ALTER TABLE public.%I RENAME COLUMN strategy_id TO script_id', target_table);
        END IF;
    END LOOP;

    FOR target_table, old_constraint, new_constraint IN
        SELECT *
        FROM (VALUES
            ('scripts', 'strategies_pkey', 'scripts_pkey'),
            ('scripts', 'strategies_owner_id_fkey', 'scripts_owner_id_fkey'),
            ('scripts', 'strategies_kind_check', 'scripts_kind_check'),
            ('script_versions', 'strategy_versions_pkey', 'script_versions_pkey'),
            ('script_versions', 'strategy_versions_strategy_id_fkey', 'script_versions_script_id_fkey'),
            ('script_versions', 'strategy_versions_strategy_id_version_key', 'script_versions_script_id_version_key'),
            ('bots', 'bots_strategy_id_fkey', 'bots_script_id_fkey'),
            ('optimizer_grid_presets', 'optimizer_grid_presets_strategy_id_fkey', 'optimizer_grid_presets_script_id_fkey'),
            ('optimizer_schedules', 'optimizer_schedules_strategy_id_fkey', 'optimizer_schedules_script_id_fkey'),
            ('script_source_metadata', 'strategy_source_metadata_pkey', 'script_source_metadata_pkey'),
            ('script_source_metadata', 'strategy_source_metadata_strategy_id_fkey', 'script_source_metadata_script_id_fkey'),
            ('script_source_comments', 'strategy_source_comments_pkey', 'script_source_comments_pkey'),
            ('script_source_comments', 'strategy_source_comments_strategy_id_fkey', 'script_source_comments_script_id_fkey'),
            ('script_engine_status', 'strategy_engine_status_pkey', 'script_engine_status_pkey'),
            ('script_engine_status', 'strategy_engine_status_strategy_id_fkey', 'script_engine_status_script_id_fkey')
        ) AS constraints(table_name, old_name, new_name)
    LOOP
        target_table_regclass := to_regclass(format('public.%I', target_table));
        IF target_table_regclass IS NOT NULL
            AND EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conrelid = target_table_regclass
                  AND conname = old_constraint
            )
            AND NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conrelid = target_table_regclass
                  AND conname = new_constraint
            )
        THEN
            EXECUTE format(
                'ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I',
                target_table,
                old_constraint,
                new_constraint
            );
        END IF;
    END LOOP;
END $$;

ALTER INDEX IF EXISTS idx_strategies_owner RENAME TO idx_scripts_owner;
ALTER INDEX IF EXISTS idx_strategies_public RENAME TO idx_scripts_public;
ALTER INDEX IF EXISTS idx_strategy_versions_strategy RENAME TO idx_script_versions_script;
ALTER INDEX IF EXISTS idx_strategy_source_metadata_provider_updated RENAME TO idx_script_source_metadata_provider_updated;
ALTER INDEX IF EXISTS idx_strategy_source_metadata_external RENAME TO idx_script_source_metadata_external;
ALTER INDEX IF EXISTS idx_strategy_source_comments_strategy_provider_sort RENAME TO idx_script_source_comments_script_provider_sort;
ALTER INDEX IF EXISTS idx_strategy_source_comments_root RENAME TO idx_script_source_comments_root;
ALTER INDEX IF EXISTS idx_strategy_engine_status_debug RENAME TO idx_script_engine_status_debug;
ALTER INDEX IF EXISTS idx_strategy_engine_status_updated RENAME TO idx_script_engine_status_updated;
ALTER INDEX IF EXISTS idx_strategy_engine_status_tv_parity RENAME TO idx_script_engine_status_tv_parity;
ALTER INDEX IF EXISTS idx_strategy_engine_status_cpu_gpu_parity RENAME TO idx_script_engine_status_cpu_gpu_parity;
ALTER INDEX IF EXISTS idx_strategy_engine_status_performance RENAME TO idx_script_engine_status_performance;
ALTER INDEX IF EXISTS idx_strategies_owner_updated RENAME TO idx_scripts_owner_updated;
ALTER INDEX IF EXISTS idx_strategies_public_updated RENAME TO idx_scripts_public_updated;
ALTER INDEX IF EXISTS idx_strategy_engine_status_cpu_gpu_exact_parity RENAME TO idx_script_engine_status_cpu_gpu_exact_parity;
ALTER INDEX IF EXISTS idx_strategy_engine_status_cpu_gpu_fast_parity RENAME TO idx_script_engine_status_cpu_gpu_fast_parity;
ALTER INDEX IF EXISTS idx_strategies_name_trgm RENAME TO idx_scripts_name_trgm;
