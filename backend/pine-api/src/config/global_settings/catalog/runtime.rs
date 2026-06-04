use super::*;

pub(super) fn append_runtime_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    runtime_process_settings(items);
    data_runtime_settings(items);
    optimizer_runtime_settings(items);
    green_launch_settings(items);
    diagnostics_settings(items, defaults, config);
    tradingview_runtime_settings(items);
    gpu_runtime_settings(items);
    frontend_and_deploy_settings(items);
}

fn runtime_process_settings(items: &mut Vec<GlobalSettingSpec>) {
    for (key, label, description, env, default) in [
        (
            "runtime.compile_isolate",
            "Compile isolate",
            "Run compilation in an isolated worker process.",
            "PINE_COMPILE_ISOLATE",
            true,
        ),
        (
            "runtime.backtest_isolate",
            "Backtest isolate",
            "Run CPU backtests in an isolated worker process.",
            "PINE_BACKTEST_ISOLATE",
            true,
        ),
        (
            "runtime.optimizer_isolate",
            "Optimizer isolate",
            "Run optimizer jobs in an isolated worker process.",
            "PINE_OPTIMIZER_ISOLATE",
            true,
        ),
        (
            "runtime.realtime_isolate",
            "Realtime isolate",
            "Run realtime sessions in an isolated worker process.",
            "PINE_REALTIME_ISOLATE",
            true,
        ),
        (
            "runtime.bot_isolate",
            "Bot isolate",
            "Run paper bots in isolated worker processes.",
            "PINE_BOT_ISOLATE",
            true,
        ),
        (
            "runtime.allow_inline_realtime",
            "Allow inline realtime",
            "Allow trusted local realtime fallback inside the API process.",
            "PINE_ALLOW_INLINE_REALTIME",
            false,
        ),
        (
            "runtime.allow_inline_bots",
            "Allow inline bots",
            "Allow trusted local bot fallback inside the API process.",
            "PINE_ALLOW_INLINE_BOTS",
            false,
        ),
        (
            "runtime.allow_inline_optimizer",
            "Allow inline optimizer",
            "Allow trusted local optimizer fallback inside the API process.",
            "PINE_ALLOW_INLINE_OPTIMIZER",
            false,
        ),
        (
            "runtime.skip_migrations",
            "Skip migrations",
            "Skip automatic database migrations at startup.",
            "PINE_SKIP_MIGRATIONS",
            false,
        ),
        (
            "runtime.hide_console",
            "Hide console",
            "Hide Windows console window for desktop-style launches.",
            "PINE_HIDE_CONSOLE",
            false,
        ),
        (
            "runtime.enable_warmup",
            "Enable runtime warmup",
            "Warm CPU/GPU runtime paths on startup.",
            "PINE_ENABLE_RUNTIME_WARMUP",
            false,
        ),
        (
            "runtime.skip_warmup",
            "Skip runtime warmup",
            "Disable runtime warmup even when enabled elsewhere.",
            "PINE_SKIP_RUNTIME_WARMUP",
            false,
        ),
    ] {
        push_env_bool(
            items,
            key,
            "runtime",
            label,
            description,
            default,
            &[env],
            "backend/pine-api/src/main.rs",
        );
    }
    for (key, label, description, env, default, max) in [
        (
            "runtime.compile_worker_timeout_secs",
            "Compile timeout",
            "Compile worker timeout in seconds.",
            "PINE_COMPILE_WORKER_TIMEOUT_SECS",
            120,
            86_400.0,
        ),
        (
            "runtime.backtest_worker_timeout_secs",
            "Backtest timeout",
            "Backtest worker timeout in seconds.",
            "PINE_BACKTEST_WORKER_TIMEOUT_SECS",
            300,
            86_400.0,
        ),
        (
            "runtime.optimizer_worker_timeout_secs",
            "Optimizer timeout",
            "Optimizer worker timeout in seconds.",
            "PINE_OPTIMIZER_WORKER_TIMEOUT_SECS",
            1800,
            172_800.0,
        ),
        (
            "runtime.compile_job_concurrency",
            "Compile concurrency",
            "Compile job semaphore size. Default auto-detects CPU parallelism.",
            "PINE_COMPILE_JOB_CONCURRENCY",
            0,
            1024.0,
        ),
        (
            "runtime.realtime_worker_db_max_connections",
            "Realtime worker DB connections",
            "Database connection cap inside realtime workers.",
            "PINE_REALTIME_WORKER_DB_MAX_CONNECTIONS",
            1,
            128.0,
        ),
        (
            "runtime.bot_worker_db_max_connections",
            "Bot worker DB connections",
            "Database connection cap inside bot workers.",
            "PINE_BOT_WORKER_DB_MAX_CONNECTIONS",
            1,
            128.0,
        ),
    ] {
        push_env_int(
            items,
            key,
            "runtime",
            label,
            description,
            default,
            &[env],
            "backend/pine-api/src/runtime_safety.rs",
            0.0,
            max,
        );
    }
}

fn data_runtime_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_string(
        items,
        "data.file_cache_dir",
        "market_data",
        "File cache dir",
        "Fallback market-data file cache directory.",
        "pine-test/data/cache",
        &["PINE_CACHE_DIR"],
        "backend/pine-api/src/data/file_cache.rs",
    );
    push_env_secret(
        items,
        "data.nasdaq_data_link_api_key",
        "market_data",
        "Nasdaq Data Link key",
        "API key for Nasdaq Data Link macro datasets.",
        "",
        &["NASDAQ_DATA_LINK_API_KEY"],
        "backend/pine-api/src/data/external_requests/macro_series.rs",
    );
    push_env_secret(
        items,
        "data.quandl_api_key",
        "market_data",
        "Quandl API key",
        "Legacy Quandl API key alias for macro datasets.",
        "",
        &["QUANDL_API_KEY"],
        "backend/pine-api/src/data/external_requests/macro_series.rs",
    );
}

fn optimizer_runtime_settings(items: &mut Vec<GlobalSettingSpec>) {
    for (key, label, description, env, default, min, max) in [
        (
            "optimizer.auto_random_trials",
            "Auto random trials",
            "Extra random verification trials for auto adaptive quality.",
            "PINE_OPTIMIZER_AUTO_RANDOM_TRIALS",
            2,
            0.0,
            10_000.0,
        ),
        (
            "optimizer.auto_local_exact_max_combos",
            "Auto local exact combos",
            "Local exact neighborhood cap for auto adaptive quality.",
            "PINE_OPTIMIZER_AUTO_LOCAL_EXACT_MAX_COMBOS",
            24,
            0.0,
            1_000_000.0,
        ),
        (
            "optimizer.verified_extra_seed_trials",
            "Verified seed trials",
            "Extra seed trials for verified adaptive quality.",
            "PINE_OPTIMIZER_VERIFIED_EXTRA_SEED_TRIALS",
            2,
            0.0,
            10_000.0,
        ),
        (
            "optimizer.verified_random_trials",
            "Verified random trials",
            "Random verification trials for verified adaptive quality.",
            "PINE_OPTIMIZER_VERIFIED_RANDOM_TRIALS",
            3,
            0.0,
            10_000.0,
        ),
        (
            "optimizer.verified_local_exact_max_combos",
            "Verified local exact combos",
            "Local exact neighborhood cap for verified adaptive quality.",
            "PINE_OPTIMIZER_VERIFIED_LOCAL_EXACT_MAX_COMBOS",
            64,
            0.0,
            1_000_000.0,
        ),
        (
            "optimizer.health_window_candidate_limit",
            "Health window candidates",
            "Candidate cap for optimizer health-window diagnostics.",
            "PINE_OPTIMIZER_HEALTH_WINDOW_CANDIDATE_LIMIT",
            12,
            0.0,
            100_000.0,
        ),
        (
            "control.autopilot_interval_secs",
            "Autopilot interval",
            "Strategy-control autopilot dry-run interval in seconds.",
            "PINE_AUTOPILOT_DRY_RUN_INTERVAL_SECS",
            60,
            10.0,
            86_400.0,
        ),
        (
            "control.autopilot_cooldown_minutes",
            "Autopilot cooldown",
            "Strategy-control autopilot dry-run cooldown in minutes.",
            "PINE_AUTOPILOT_DRY_RUN_COOLDOWN_MINUTES",
            15,
            1.0,
            10_080.0,
        ),
        (
            "control.radar_interval_minutes",
            "Radar interval",
            "Opportunity radar schedule interval in minutes.",
            "PINE_OPPORTUNITY_RADAR_INTERVAL_MINUTES",
            60,
            15.0,
            1440.0,
        ),
        (
            "control.radar_lookback_days",
            "Radar lookback",
            "Opportunity radar market-fit lookback in days.",
            "PINE_OPPORTUNITY_RADAR_LOOKBACK_DAYS",
            180,
            30.0,
            365.0,
        ),
        (
            "control.radar_max_evals",
            "Radar max evals",
            "Opportunity radar adaptive max evaluations.",
            "PINE_OPPORTUNITY_RADAR_MAX_EVALS",
            1600,
            240.0,
            50_000.0,
        ),
        (
            "control.radar_scout_evals",
            "Radar scout evals",
            "Opportunity radar adaptive scout evaluations.",
            "PINE_OPPORTUNITY_RADAR_SCOUT_EVALS",
            360,
            80.0,
            50_000.0,
        ),
        (
            "control.radar_top_k",
            "Radar top K",
            "Opportunity radar result shortlist size.",
            "PINE_OPPORTUNITY_RADAR_TOP_K",
            30,
            5.0,
            100.0,
        ),
        (
            "control.radar_cooldown_minutes",
            "Radar cooldown",
            "Opportunity radar guard cooldown in minutes.",
            "PINE_OPPORTUNITY_RADAR_COOLDOWN_MINUTES",
            120,
            15.0,
            1440.0,
        ),
        (
            "control.radar_verification_trades",
            "Radar verification trades",
            "Minimum exact-verification trade count for radar guard policy.",
            "PINE_OPPORTUNITY_RADAR_VERIFICATION_TRADES",
            2,
            0.0,
            100_000.0,
        ),
    ] {
        push_env_int(
            items,
            key,
            key.split('.').next().unwrap_or("optimizer"),
            label,
            description,
            default,
            &[env],
            "backend/pine-api/src/handlers/control/actions/radar.rs",
            min,
            max,
        );
    }
    for (key, label, description, env, default, min, max) in [
        (
            "control.radar_start_threshold",
            "Radar start threshold",
            "Opportunity radar bot start threshold.",
            "PINE_OPPORTUNITY_RADAR_START_THRESHOLD",
            0.78,
            0.0,
            1.0,
        ),
        (
            "control.radar_stop_threshold",
            "Radar stop threshold",
            "Opportunity radar bot stop threshold.",
            "PINE_OPPORTUNITY_RADAR_STOP_THRESHOLD",
            0.45,
            0.0,
            1.0,
        ),
        (
            "control.radar_max_degradation",
            "Radar max degradation",
            "Opportunity radar max tolerated strategy degradation.",
            "PINE_OPPORTUNITY_RADAR_MAX_DEGRADATION",
            0.22,
            0.0,
            1.0,
        ),
        (
            "control.radar_min_regime_score",
            "Radar min regime",
            "Opportunity radar minimum regime score.",
            "PINE_OPPORTUNITY_RADAR_MIN_REGIME_SCORE",
            0.60,
            0.0,
            1.0,
        ),
        (
            "control.radar_verification_ratio",
            "Radar verification ratio",
            "Opportunity radar minimum verification score ratio.",
            "PINE_OPPORTUNITY_RADAR_VERIFICATION_RATIO",
            0.90,
            0.0,
            1.0,
        ),
    ] {
        push_env_number(
            items,
            key,
            "control",
            label,
            description,
            default,
            &[env],
            "backend/pine-api/src/handlers/control/actions/radar.rs",
            min,
            max,
        );
    }
    push_env_bool(
        items,
        "control.autopilot_enabled",
        "control",
        "Autopilot enabled",
        "Enable strategy-control autopilot dry-run processing.",
        true,
        &["PINE_AUTOPILOT_DRY_RUN_ENABLED"],
        "backend/pine-api/src/handlers/control/autopilot.rs",
    );
    push_env_string(
        items,
        "control.radar_timezone",
        "control",
        "Radar timezone",
        "Opportunity radar schedule timezone.",
        "UTC",
        &["PINE_OPPORTUNITY_RADAR_TIMEZONE"],
        "backend/pine-api/src/handlers/control/actions/radar.rs",
    );
    push_env_string(
        items,
        "control.radar_sort_by",
        "control",
        "Radar sort metric",
        "Opportunity radar optimizer sort metric.",
        "sharpe",
        &["PINE_OPPORTUNITY_RADAR_SORT_BY"],
        "backend/pine-api/src/handlers/control/actions/radar.rs",
    );
    push_env_string(
        items,
        "control.radar_action_mode",
        "control",
        "Radar action mode",
        "Opportunity radar health-policy action mode.",
        "observe",
        &["PINE_OPPORTUNITY_RADAR_ACTION_MODE"],
        "backend/pine-api/src/handlers/control/actions/radar.rs",
    );
}

fn green_launch_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_string(
        items,
        "control.green_scan_user_email",
        "control",
        "Green scan user email",
        "Default user email for green-launch scan CLI runs.",
        "",
        &["PINE_GREEN_SCAN_USER_EMAIL"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_bool(
        items,
        "control.green_scan_allow_concurrent",
        "control",
        "Allow concurrent scan",
        "Allow green-launch scans to run concurrently.",
        false,
        &["PINE_GREEN_SCAN_ALLOW_CONCURRENT"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_int(
        items,
        "control.green_scan_max_cpu_threads",
        "control",
        "Green scan CPU threads",
        "Maximum CPU threads for green-launch scans. Zero leaves Rayon default behavior.",
        0,
        &["PINE_GREEN_SCAN_MAX_CPU_THREADS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        0.0,
        1024.0,
    );
    push_env_string(
        items,
        "control.green_scan_adaptive_quality",
        "control",
        "Green scan quality",
        "Optional adaptive quality policy override for green-launch scans.",
        "",
        &["PINE_GREEN_SCAN_ADAPTIVE_QUALITY"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_int(
        items,
        "control.green_discovery_pockets",
        "control",
        "Discovery pockets",
        "Number of discovery market pockets to scan after a green-launch pass.",
        0,
        &["PINE_GREEN_DISCOVERY_POCKETS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        0.0,
        1000.0,
    );
    push_env_list(
        items,
        "control.green_launch_symbols",
        "control",
        "Green launch symbols",
        "Default symbol priority list for green-launch scans.",
        &["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"],
        &["PINE_GREEN_LAUNCH_SYMBOLS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_list(
        items,
        "control.green_launch_timeframes",
        "control",
        "Green launch timeframes",
        "Default timeframe priority list for green-launch scans.",
        &["5m", "15m", "30m", "1h", "4h", "1d"],
        &["PINE_GREEN_LAUNCH_TIMEFRAMES"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_int(
        items,
        "control.green_launch_lookback_days",
        "control",
        "Green lookback",
        "Default green-launch lookback in days.",
        180,
        &["PINE_GREEN_LAUNCH_LOOKBACK_DAYS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        30.0,
        540.0,
    );
    push_env_int(
        items,
        "control.green_launch_max_evals",
        "control",
        "Green max evals",
        "Default adaptive max evaluations for green-launch scans.",
        240,
        &["PINE_GREEN_LAUNCH_MAX_EVALS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        24.0,
        50_000.0,
    );
    push_env_int(
        items,
        "control.green_launch_scout_evals",
        "control",
        "Green scout evals",
        "Default adaptive scout evaluations for green-launch scans.",
        80,
        &["PINE_GREEN_LAUNCH_SCOUT_EVALS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        8.0,
        50_000.0,
    );
    push_env_int(
        items,
        "control.green_launch_top_k",
        "control",
        "Green top K",
        "Default result shortlist size for green-launch scans.",
        20,
        &["PINE_GREEN_LAUNCH_TOP_K"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        1.0,
        100.0,
    );
    push_env_list(
        items,
        "control.green_discovery_symbols",
        "control",
        "Discovery symbols",
        "Default symbol priority list for green-launch discovery scans.",
        &[
            "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT",
            "LINKUSDT", "AVAXUSDT", "DOTUSDT", "LTCUSDT", "TRXUSDT",
        ],
        &["PINE_GREEN_DISCOVERY_SYMBOLS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_list(
        items,
        "control.green_discovery_timeframes",
        "control",
        "Discovery timeframes",
        "Default timeframe priority list for green-launch discovery scans.",
        &["5m", "15m", "30m", "1h", "4h", "1d"],
        &["PINE_GREEN_DISCOVERY_TIMEFRAMES"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
    );
    push_env_int(
        items,
        "control.green_pocket_max_evals",
        "control",
        "Pocket max evals",
        "Adaptive max evaluations for green-launch pocket scans.",
        900,
        &["PINE_GREEN_POCKET_MAX_EVALS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        24.0,
        50_000.0,
    );
    push_env_int(
        items,
        "control.green_pocket_scout_evals",
        "control",
        "Pocket scout evals",
        "Adaptive scout evaluations for green-launch pocket scans.",
        160,
        &["PINE_GREEN_POCKET_SCOUT_EVALS"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        1.0,
        50_000.0,
    );
    push_env_int(
        items,
        "control.green_pocket_top_k",
        "control",
        "Pocket top K",
        "Result shortlist size for green-launch pocket scans.",
        20,
        &["PINE_GREEN_POCKET_TOP_K"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        1.0,
        100.0,
    );
    push_env_int(
        items,
        "control.green_pocket_min_trades",
        "control",
        "Pocket min trades",
        "Minimum trade count for viable green-launch pocket results.",
        8,
        &["PINE_GREEN_POCKET_MIN_TRADES"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        0.0,
        100_000.0,
    );
    push_env_number(
        items,
        "control.green_pocket_max_drawdown_pct",
        "control",
        "Pocket max drawdown",
        "Maximum tolerated drawdown percentage for viable pocket results.",
        45.0,
        &["PINE_GREEN_POCKET_MAX_DRAWDOWN_PCT"],
        "backend/pine-api/src/handlers/control/green_launch_scan.rs",
        0.0,
        100.0,
    );
}

fn diagnostics_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    push_env_string(
        items,
        "logging.rust_log",
        "logging",
        "Rust log filter",
        "RUST_LOG tracing filter override.",
        "",
        &["RUST_LOG"],
        "backend/pine-api/src/logging.rs",
    );
    push_int(
        items,
        "observability.server_log_history_limit",
        "observability",
        "Server log history",
        "Number of recent server console/tracing log entries retained for the admin live log view.",
        defaults.observability.server_log_history_limit as i64,
        config.observability.server_log_history_limit as i64,
        &["PINE_SERVER_LOG_HISTORY_LIMIT"],
        "backend/pine-api/src/config/observability.rs",
        MIN_OBSERVABILITY_HISTORY_LIMIT as f64,
        MAX_OBSERVABILITY_HISTORY_LIMIT as f64,
    );
    push_int(
        items,
        "observability.sql_query_history_limit",
        "observability",
        "SQL query history",
        "Number of recent SQL query trace entries retained for the admin database live history.",
        defaults.observability.sql_query_history_limit as i64,
        config.observability.sql_query_history_limit as i64,
        &["PINE_SQL_QUERY_HISTORY_LIMIT"],
        "backend/pine-api/src/config/observability.rs",
        MIN_OBSERVABILITY_HISTORY_LIMIT as f64,
        MAX_OBSERVABILITY_HISTORY_LIMIT as f64,
    );
    for (key, label, description, env) in [
        (
            "diagnostics.detailed_runtime_profiling",
            "Runtime profiling",
            "Enable detailed runtime profiling hooks.",
            "PINE_DETAILED_RUNTIME_PROFILING",
        ),
        (
            "diagnostics.runtime_validate_builtins",
            "Validate builtins",
            "Enable runtime builtin validation checks.",
            "PINE_RUNTIME_VALIDATE_BUILTINS",
        ),
        (
            "diagnostics.cpu_strategy_trace",
            "CPU strategy trace",
            "Enable CPU strategy execution tracing.",
            "PINE_CPU_STRATEGY_TRACE",
        ),
        (
            "diagnostics.cpu_var_trace",
            "CPU var trace",
            "Enable CPU variable load tracing.",
            "PINE_CPU_VAR_TRACE",
        ),
        (
            "diagnostics.trace_compile_stages",
            "Compile stage trace",
            "Trace compiler stage timings.",
            "PINE_TRACE_COMPILE_STAGES",
        ),
        (
            "diagnostics.trace_codegen_progress",
            "Codegen progress trace",
            "Trace codegen progress in compiler logs.",
            "PINE_TRACE_CODEGEN_PROGRESS",
        ),
    ] {
        push_env_bool(
            items,
            key,
            "diagnostics",
            label,
            description,
            false,
            &[env],
            "backend/pine-runtime/src/interpreter/context/runtime.rs",
        );
    }
    for (key, label, description, env) in [
        (
            "diagnostics.cpu_strategy_trace_start",
            "Strategy trace start",
            "First bar index for CPU strategy tracing. Zero means from the beginning.",
            "PINE_CPU_STRATEGY_TRACE_START",
        ),
        (
            "diagnostics.cpu_strategy_trace_end",
            "Strategy trace end",
            "Last bar index for CPU strategy tracing. Zero leaves runtime default behavior.",
            "PINE_CPU_STRATEGY_TRACE_END",
        ),
        (
            "diagnostics.cpu_var_trace_start",
            "Var trace start",
            "First bar index for CPU variable tracing. Zero means from the beginning.",
            "PINE_CPU_VAR_TRACE_START",
        ),
        (
            "diagnostics.cpu_var_trace_end",
            "Var trace end",
            "Last bar index for CPU variable tracing. Zero leaves runtime default behavior.",
            "PINE_CPU_VAR_TRACE_END",
        ),
    ] {
        push_env_int(
            items,
            key,
            "diagnostics",
            label,
            description,
            0,
            &[env],
            "backend/pine-runtime/src/interpreter/strategy/trace.rs",
            0.0,
            10_000_000.0,
        );
    }
    push_env_int(
        items,
        "runtime.rayon_num_threads",
        "runtime",
        "Rayon threads",
        "Global Rayon worker thread count. Zero leaves Rayon default behavior.",
        0,
        &["RAYON_NUM_THREADS"],
        "backend/pine-api/src/bin/green_launch_scan.rs",
        0.0,
        1024.0,
    );
}

fn tradingview_runtime_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_string(
        items,
        "tradingview.golden_dir",
        "tradingview",
        "Golden dir",
        "TradingView golden fixture directory.",
        "",
        &["PINE_TV_GOLDEN_DIR"],
        "backend/pine-api/src/paths.rs",
    );
    push_env_string(
        items,
        "tradingview.runner_node",
        "tradingview",
        "Runner node",
        "Node.js command used by TradingView capture runner.",
        "node",
        &["PINE_TV_RUNNER_NODE"],
        "backend/pine-api/src/handlers/tradingview_run/capture/runner.rs",
    );
    push_env_bool(
        items,
        "tradingview.compare_gpu_probes",
        "tradingview",
        "GPU probes",
        "Run GPU parity probes during TradingView local compare.",
        false,
        &["PINE_TV_COMPARE_GPU_PROBES"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/capture.rs",
    );
    push_env_string(
        items,
        "tradingview.gpu_probe_mode",
        "tradingview",
        "GPU probe mode",
        "GPU probe mode: exact, fast, or both.",
        "both",
        &["PINE_TV_GPU_PROBE_MODE"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/capture.rs",
    );
    push_env_int(
        items,
        "tradingview.gpu_probe_delay_ms",
        "tradingview",
        "GPU probe delay",
        "Delay before GPU probe acquisition in milliseconds.",
        0,
        &["PINE_TV_GPU_PROBE_DELAY_MS"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/capture.rs",
        0.0,
        3_600_000.0,
    );
    push_env_int(
        items,
        "tradingview.gpu_probe_jobs",
        "tradingview",
        "GPU probe jobs",
        "Cross-process GPU probe concurrency slots. Zero disables locking.",
        0,
        &["PINE_TV_GPU_PROBE_JOBS"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/capture.rs",
        0.0,
        1024.0,
    );
    push_env_string(
        items,
        "tradingview.gpu_probe_lock_dir",
        "tradingview",
        "GPU probe lock dir",
        "Directory used for GPU probe lock files.",
        "pine_tv_gpu_probe_locks",
        &["PINE_TV_GPU_PROBE_LOCK_DIR"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/capture.rs",
    );
    push_env_bool(
        items,
        "tradingview.skip_local_screenshot",
        "tradingview",
        "Skip local screenshot",
        "Skip local chart screenshot generation during compare.",
        false,
        &["PINE_TV_SKIP_LOCAL_SCREENSHOT"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/capture.rs",
    );
    push_env_bool(
        items,
        "tradingview.gpu_sidecar_debug",
        "tradingview",
        "GPU sidecar debug",
        "Enable request.security GPU sidecar debug logging.",
        false,
        &["PINE_GPU_EXACT_SIDECAR_DEBUG"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/execute.rs",
    );
    push_env_string(
        items,
        "tradingview.gpu_sidecar_debug_path",
        "tradingview",
        "GPU sidecar debug path",
        "Optional debug log path for GPU exact sidecars.",
        "",
        &["PINE_GPU_EXACT_SIDECAR_DEBUG_PATH"],
        "backend/pine-api/src/handlers/tradingview_run/local_compare/execute.rs",
    );
}

fn gpu_runtime_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_string(
        items,
        "gpu.cuda_arch",
        "gpu",
        "CUDA arch",
        "CUDA architecture used for PTX compilation.",
        "compute_52",
        &["PINECUDA_ARCH"],
        "backend/pine-gpu/src/cuda_runtime_ptx/paths.rs",
    );
    push_env_string(
        items,
        "gpu.cuda_cache_dir",
        "gpu",
        "CUDA cache dir",
        "Native CUDA/PTX artifact cache directory.",
        "pine-cuda-cache",
        &["PINECUDA_CACHE_DIR"],
        "backend/pine-gpu/src/cuda_runtime_ptx/paths.rs",
    );
    push_env_string(
        items,
        "gpu.nvrtc_path",
        "gpu",
        "NVRTC path",
        "Explicit NVRTC runtime library path.",
        "",
        &["PINECUDA_NVRTC"],
        "backend/pine-gpu/src/cuda_runtime_ptx/discovery.rs",
    );
    push_env_string(
        items,
        "gpu.nvcc_path",
        "gpu",
        "NVCC path",
        "Explicit nvcc executable path.",
        "",
        &["PINECUDA_NVCC"],
        "backend/pine-gpu/src/cuda_runtime_ptx/discovery.rs",
    );
    push_env_string(
        items,
        "gpu.cuda_path",
        "gpu",
        "CUDA path",
        "CUDA toolkit root path.",
        "",
        &["CUDA_PATH", "CUDA_HOME"],
        "backend/pine-gpu/src/cuda_runtime_ptx/discovery.rs",
    );
    for (key, label, description, env, default, min, max) in [
        (
            "gpu.fast_max_register_count",
            "Fast max registers",
            "Optional max register count for fast-minimal kernels. Zero disables.",
            "PINECUDA_FAST_MAXRREGCOUNT",
            0,
            0.0,
            255.0,
        ),
        (
            "gpu.fast_block_size",
            "Fast block size",
            "CUDA fast runtime block size.",
            "PINECUDA_FAST_BLOCK_SIZE",
            256,
            1.0,
            2048.0,
        ),
        (
            "gpu.block_size",
            "Default block size",
            "CUDA default runtime block size.",
            "PINECUDA_BLOCK_SIZE",
            256,
            1.0,
            2048.0,
        ),
        (
            "gpu.device_session_cache_cap",
            "Device session cache",
            "Native CUDA device session cache capacity.",
            "PINE_NATIVE_DEVICE_SESSION_CACHE_CAP",
            1,
            0.0,
            1024.0,
        ),
        (
            "gpu.cuda_export_instruction_cap",
            "CUDA export cap",
            "Max live instructions before native CUDA artifact export is skipped.",
            "PINE_NATIVE_CUDA_EXPORT_MAX_TOTAL_INSTRUCTIONS",
            100_000,
            1.0,
            10_000_000.0,
        ),
    ] {
        push_env_int(
            items,
            key,
            "gpu",
            label,
            description,
            default,
            &[env],
            "backend/pine-gpu/src/cuda_runtime_ptx/options.rs",
            min,
            max,
        );
    }
    push_env_bool(
        items,
        "gpu.fast_trace",
        "gpu",
        "Fast trace",
        "Enable verbose native CUDA fast runtime tracing.",
        false,
        &["PINE_GPU_FAST_TRACE"],
        "backend/pine-gpu/src/native_codegen_runtime.rs",
    );
    push_env_bool(
        items,
        "gpu.stack_limit_strict",
        "gpu",
        "Strict stack limit",
        "Treat CUDA stack-limit configuration failures as hard errors.",
        false,
        &["PINE_GPU_STACK_LIMIT_STRICT"],
        "backend/pine-gpu/src/native_codegen_runtime/stack_limit.rs",
    );
}

fn frontend_and_deploy_settings(items: &mut Vec<GlobalSettingSpec>) {
    for (key, category, label, description, env, default, file, secret) in [
        (
            "frontend.api_url",
            "frontend",
            "Frontend API URL",
            "Vite API base URL used by the browser bundle.",
            "VITE_API_URL",
            "http://localhost:508",
            "frontend/.env.example",
            false,
        ),
        (
            "frontend.tv_collector_api_url",
            "frontend",
            "Collector API URL",
            "Optional TradingView collector API base URL for the browser bundle.",
            "VITE_TV_COLLECTOR_API_URL",
            "",
            "frontend/.env.example",
            false,
        ),
        (
            "frontend.auth_only_ports",
            "frontend",
            "Auth-only frontend ports",
            "Comma-separated frontend ports where the browser bundle skips the landing page.",
            "VITE_AUTH_ONLY_FRONTEND_PORTS",
            "507",
            "frontend/.env.example",
            false,
        ),
        (
            "deploy.frontend_port",
            "deploy",
            "Frontend port",
            "Backward-compatible auth frontend deploy port from deploy env files.",
            "FRONTEND_PORT",
            "507",
            "deploy/ubuntu/config.env",
            false,
        ),
        (
            "deploy.frontend_auth_port",
            "deploy",
            "Auth frontend port",
            "Deploy port for the frontend entry that opens authorization without the landing page.",
            "FRONTEND_AUTH_PORT",
            "507",
            "deploy/ubuntu/config.env",
            false,
        ),
        (
            "deploy.frontend_public_port",
            "deploy",
            "Public frontend port",
            "Deploy port for the frontend entry that keeps the public landing page.",
            "FRONTEND_PUBLIC_PORT",
            "510",
            "deploy/ubuntu/config.env",
            false,
        ),
        (
            "deploy.tv_collector_port",
            "deploy",
            "TV collector port",
            "TradingView collector service port from deploy env files.",
            "PINE_TV_COLLECTOR_PORT",
            "509",
            "deploy/ubuntu/config.env",
            false,
        ),
        (
            "deploy.remote_host",
            "deploy",
            "Remote host",
            "Deployment SSH host.",
            "REMOTE_HOST",
            "178.69.22.246",
            "deploy/ubuntu/remote.env",
            false,
        ),
        (
            "deploy.remote_port",
            "deploy",
            "Remote port",
            "Deployment SSH port.",
            "REMOTE_PORT",
            "22",
            "deploy/ubuntu/remote.env",
            false,
        ),
        (
            "deploy.remote_user",
            "deploy",
            "Remote user",
            "Deployment SSH user.",
            "REMOTE_USER",
            "user",
            "deploy/ubuntu/remote.env",
            false,
        ),
        (
            "deploy.remote_dir",
            "deploy",
            "Remote directory",
            "Deployment target directory.",
            "REMOTE_DIR",
            "/opt/pine",
            "deploy/ubuntu/remote.env",
            false,
        ),
        (
            "deploy.ssh_password",
            "deploy",
            "SSH password",
            "Deployment SSH password from env file.",
            "SSH_PASS",
            "",
            "deploy/ubuntu/remote.env",
            true,
        ),
    ] {
        let current = std::env::var(env).unwrap_or_else(|_| default.to_string());
        let item = spec(
            key,
            category,
            label,
            description,
            if secret {
                GlobalSettingValueType::SecretString
            } else {
                GlobalSettingValueType::String
            },
            json!(default),
            json!(current),
            &[env],
            file,
        )
        .restart()
        .with_secret(secret);
        push(items, item);
    }

    push_env_string(
        items,
        "deploy.artifact_dir",
        "deploy",
        "Artifact dir",
        "Local deploy bundle artifact directory.",
        "deploy/ubuntu/.artifacts",
        &["ARTIFACT_DIR"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_string(
        items,
        "deploy.remote_tar",
        "deploy",
        "Remote archive path",
        "Remote temporary path for uploaded deploy bundle archive.",
        "/tmp/pine_bundle_<build_id>.tar.gz",
        &["REMOTE_TAR"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_bool(
        items,
        "deploy.keep_tar",
        "deploy",
        "Keep archive",
        "Keep the local deploy bundle archive after deployment.",
        false,
        &["KEEP_TAR"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_bool(
        items,
        "deploy.use_systemd",
        "deploy",
        "Use systemd",
        "Use systemd services during remote deployment.",
        true,
        &["USE_SYSTEMD"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_bool(
        items,
        "deploy.restart_collector",
        "deploy",
        "Restart collector",
        "Restart TradingView collector during remote deployment.",
        true,
        &["RESTART_COLLECTOR"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_bool(
        items,
        "deploy.enable_collector_on_boot",
        "deploy",
        "Collector on boot",
        "Enable TradingView collector systemd service on boot.",
        true,
        &["ENABLE_COLLECTOR_ON_BOOT"],
        "deploy/ubuntu/config.env",
    );
    push_env_string(
        items,
        "deploy.service_user",
        "deploy",
        "Service user",
        "Linux user for installed systemd services. Empty uses owner of deploy directory.",
        "",
        &["PINE_SERVICE_USER"],
        "deploy/ubuntu/install_systemd.sh",
    );
    push_env_string(
        items,
        "deploy.service_group",
        "deploy",
        "Service group",
        "Linux group for installed systemd services. Empty resolves from service user.",
        "",
        &["PINE_SERVICE_GROUP"],
        "deploy/ubuntu/install_systemd.sh",
    );
    push_env_bool(
        items,
        "deploy.auto_install_deps",
        "deploy",
        "Auto install deps",
        "Install missing remote runtime dependencies during deployment.",
        true,
        &["AUTO_INSTALL_DEPS"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_bool(
        items,
        "deploy.check_internet",
        "deploy",
        "Check internet",
        "Check remote internet connectivity during dependency setup.",
        true,
        &["CHECK_INTERNET"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_bool(
        items,
        "deploy.set_database_url",
        "deploy",
        "Set database URL",
        "Write DATABASE_URL into remote config.env from Postgres deploy values.",
        true,
        &["SET_DATABASE_URL"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_string(
        items,
        "deploy.postgres_user",
        "deploy",
        "Postgres user",
        "Postgres user used by deploy scripts.",
        "postgres",
        &["POSTGRES_USER"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_secret(
        items,
        "deploy.postgres_password",
        "deploy",
        "Postgres password",
        "Postgres password used by deploy scripts.",
        "postgres",
        &["POSTGRES_PASSWORD"],
        "deploy/ubuntu/deploy_remote.sh",
    );
    push_env_string(
        items,
        "deploy.postgres_db",
        "deploy",
        "Postgres database",
        "Postgres database name used by deploy scripts.",
        "pine",
        &["POSTGRES_DB"],
        "deploy/ubuntu/deploy_remote.sh",
    );
}
