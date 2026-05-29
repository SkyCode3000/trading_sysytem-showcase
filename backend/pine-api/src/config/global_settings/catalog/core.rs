use super::*;

pub(super) fn append_core_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    cache_settings(items, defaults, config);
    redis_settings(items, defaults, config);
    api_limit_settings(items, defaults, config);
    oauth_settings(items, defaults, config);
    realtime_settings(items, defaults, config);
    paper_trade_settings(items, defaults, config);
    partition_settings(items, defaults, config);
    compiler_settings(items, defaults, config);
    ai_settings(items);
    telegram_settings(items, defaults, config);
    speech_settings(items, defaults, config);
    speech_sidecar_settings(items);
    render_settings(items);
    collector_settings(items, defaults, config);
}

fn cache_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    let fields = [
        (
            "cache.exchange_info_ttl_secs",
            "Exchange info TTL",
            "Cached exchange info lifetime in seconds.",
            defaults.cache.exchange_info_ttl_secs,
            config.cache.exchange_info_ttl_secs,
            "PINE_CACHE_EXCHANGE_INFO_TTL_SECS",
        ),
        (
            "cache.symbol_meta_ttl_secs",
            "Symbol metadata TTL",
            "Cached symbol metadata lifetime in seconds.",
            defaults.cache.symbol_meta_ttl_secs,
            config.cache.symbol_meta_ttl_secs,
            "PINE_CACHE_SYMBOL_META_TTL_SECS",
        ),
        (
            "cache.ohlcv_ttl_secs",
            "Live OHLCV TTL",
            "Cached live OHLCV lifetime in seconds.",
            defaults.cache.ohlcv_ttl_secs,
            config.cache.ohlcv_ttl_secs,
            "PINE_CACHE_OHLCV_TTL_SECS",
        ),
        (
            "cache.historical_ohlcv_ttl_secs",
            "Historical OHLCV TTL",
            "Cached historical OHLCV lifetime in seconds.",
            defaults.cache.historical_ohlcv_ttl_secs,
            config.cache.historical_ohlcv_ttl_secs,
            "PINE_CACHE_HISTORICAL_OHLCV_TTL_SECS",
        ),
        (
            "cache.ticks_ttl_secs",
            "Ticks TTL",
            "Cached tick-data lifetime in seconds.",
            defaults.cache.ticks_ttl_secs,
            config.cache.ticks_ttl_secs,
            "PINE_CACHE_TICKS_TTL_SECS",
        ),
        (
            "cache.backtest_ttl_secs",
            "Backtest cache TTL",
            "Cached backtest response lifetime in seconds.",
            defaults.cache.backtest_ttl_secs,
            config.cache.backtest_ttl_secs,
            "PINE_CACHE_BACKTEST_TTL_SECS",
        ),
        (
            "cache.cleanup_interval_secs",
            "Cache cleanup interval",
            "Local cache cleanup interval in seconds.",
            defaults.cache.cleanup_interval_secs,
            config.cache.cleanup_interval_secs,
            "PINE_CACHE_CLEANUP_INTERVAL_SECS",
        ),
        (
            "cache.local_max_entries",
            "Local cache max entries",
            "Maximum in-memory cache entries.",
            defaults.cache.local_max_entries as u64,
            config.cache.local_max_entries as u64,
            "PINE_CACHE_LOCAL_MAX_ENTRIES",
        ),
    ];
    for (key, label, description, default, current, env) in fields {
        push_int(
            items,
            key,
            "cache",
            label,
            description,
            default,
            current,
            &[env],
            "backend/pine-api/src/config/cache.rs",
            0.0,
            31_536_000.0,
        );
    }
}

fn redis_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    push_secret(
        items,
        "redis.url",
        "redis",
        "Redis URL",
        "Optional Redis cache connection URL.",
        json_opt(defaults.redis.url.as_deref()),
        json_opt(config.redis.url.as_deref()),
        &["PINE_REDIS_URL"],
        "backend/pine-api/src/config/redis.rs",
        true,
    );
    push_string(
        items,
        "redis.key_prefix",
        "redis",
        "Redis key prefix",
        "Namespace prefix for Redis cache keys.",
        defaults.redis.key_prefix.clone(),
        config.redis.key_prefix.clone(),
        &["PINE_REDIS_KEY_PREFIX"],
        "backend/pine-api/src/config/redis.rs",
    );
    push_int(
        items,
        "redis.connect_timeout_secs",
        "redis",
        "Redis connect timeout",
        "Redis connection timeout in seconds.",
        defaults.redis.connect_timeout_secs,
        config.redis.connect_timeout_secs,
        &["PINE_REDIS_CONNECT_TIMEOUT_SECS"],
        "backend/pine-api/src/config/redis.rs",
        1.0,
        120.0,
    );
}

fn api_limit_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    push_optional_int(
        items,
        "api.rate_limit_per_sec",
        "api_limits",
        "API rate limit",
        "Global API rate limit per second. Null disables the limit.",
        defaults.api_limits.rate_limit_per_sec,
        config.api_limits.rate_limit_per_sec,
        &["PINE_API_RATE_LIMIT_PER_SEC"],
        "backend/pine-api/src/config/limits.rs",
        1.0,
        100_000.0,
    );
    push_int(
        items,
        "api.max_body_bytes",
        "api_limits",
        "Max body bytes",
        "Maximum HTTP request body size in bytes.",
        defaults.api_limits.max_body_bytes,
        config.api_limits.max_body_bytes,
        &["PINE_API_MAX_BODY_BYTES"],
        "backend/pine-api/src/config/limits.rs",
        1024.0,
        512.0 * 1024.0 * 1024.0,
    );
    push_int(
        items,
        "api.timeout_secs",
        "api_limits",
        "API timeout",
        "Per-request timeout in seconds.",
        defaults.api_limits.timeout_secs,
        config.api_limits.timeout_secs,
        &["PINE_API_TIMEOUT_SECS"],
        "backend/pine-api/src/config/limits.rs",
        1.0,
        3600.0,
    );
}

fn oauth_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    push(
        items,
        spec(
            "oauth.google_client_id",
            "oauth",
            "Google client ID",
            "Google OAuth client ID for sign-in.",
            GlobalSettingValueType::String,
            json_opt(defaults.oauth.google_client_id.as_deref()),
            json_opt(config.oauth.google_client_id.as_deref()),
            &["PINE_GOOGLE_OAUTH_CLIENT_ID"],
            "backend/pine-api/src/config/oauth.rs",
        )
        .restart(),
    );
    push_secret(
        items,
        "oauth.google_client_secret",
        "oauth",
        "Google client secret",
        "Google OAuth client secret for sign-in.",
        json_opt(defaults.oauth.google_client_secret.as_deref()),
        json_opt(config.oauth.google_client_secret.as_deref()),
        &["PINE_GOOGLE_OAUTH_CLIENT_SECRET"],
        "backend/pine-api/src/config/oauth.rs",
        true,
    );
    push(
        items,
        spec(
            "oauth.google_redirect_url",
            "oauth",
            "Google redirect URL",
            "Google OAuth redirect callback URL.",
            GlobalSettingValueType::String,
            json_opt(defaults.oauth.google_redirect_url.as_deref()),
            json_opt(config.oauth.google_redirect_url.as_deref()),
            &["PINE_GOOGLE_OAUTH_REDIRECT_URL"],
            "backend/pine-api/src/config/oauth.rs",
        )
        .restart(),
    );
}

fn realtime_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    push_optional_int(
        items,
        "realtime.session_ttl_secs",
        "realtime",
        "Realtime session TTL",
        "Inactive realtime session lifetime in seconds. Null disables cleanup.",
        defaults.realtime.session_ttl_secs,
        config.realtime.session_ttl_secs,
        &["PINE_REALTIME_SESSION_TTL_SECS"],
        "backend/pine-api/src/config/realtime.rs",
        1.0,
        86_400.0,
    );
    push_optional_int(
        items,
        "realtime.rate_limit_per_sec",
        "realtime",
        "Realtime rate limit",
        "Maximum realtime updates per second per session. Null disables the limit.",
        defaults.realtime.rate_limit_per_sec.map(u64::from),
        config.realtime.rate_limit_per_sec.map(u64::from),
        &["PINE_REALTIME_RATE_LIMIT_PER_SEC"],
        "backend/pine-api/src/config/realtime.rs",
        1.0,
        1000.0,
    );
}

fn paper_trade_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    for (key, label, description, default, current, env, min, max) in [
        (
            "paper_trade.maker_fee_bps",
            "Maker fee",
            "Default maker fee in basis points.",
            defaults.paper_trade.maker_fee_bps,
            config.paper_trade.maker_fee_bps,
            "PAPER_TRADE_MAKER_FEE_BPS",
            0.0,
            10_000.0,
        ),
        (
            "paper_trade.taker_fee_bps",
            "Taker fee",
            "Default taker fee in basis points.",
            defaults.paper_trade.taker_fee_bps,
            config.paper_trade.taker_fee_bps,
            "PAPER_TRADE_TAKER_FEE_BPS",
            0.0,
            10_000.0,
        ),
        (
            "paper_trade.slippage_bps",
            "Slippage",
            "Default simulated slippage in basis points.",
            defaults.paper_trade.slippage_bps,
            config.paper_trade.slippage_bps,
            "PAPER_TRADE_SLIPPAGE_BPS",
            0.0,
            10_000.0,
        ),
        (
            "paper_trade.spread_bps",
            "Spread",
            "Synthetic bid/ask spread in basis points.",
            defaults.paper_trade.spread_bps,
            config.paper_trade.spread_bps,
            "PAPER_TRADE_SPREAD_BPS",
            0.0,
            10_000.0,
        ),
        (
            "paper_trade.market_impact_bps",
            "Market impact",
            "Additional taker price impact in basis points.",
            defaults.paper_trade.market_impact_bps,
            config.paper_trade.market_impact_bps,
            "PAPER_TRADE_MARKET_IMPACT_BPS",
            0.0,
            10_000.0,
        ),
        (
            "paper_trade.volume_participation_rate",
            "Volume participation",
            "Maximum share of bar/tick volume available to the paper matcher.",
            defaults.paper_trade.volume_participation_rate,
            config.paper_trade.volume_participation_rate,
            "PAPER_TRADE_VOLUME_PARTICIPATION_RATE",
            0.0,
            1.0,
        ),
    ] {
        push_number(
            items,
            key,
            "paper_trade",
            label,
            description,
            default,
            current,
            &[env],
            "backend/pine-api/src/config/partition.rs",
            min,
            max,
        );
    }
    push_int(
        items,
        "paper_trade.latency_ms",
        "paper_trade",
        "Order latency",
        "Market-time delay before submitted paper orders can execute.",
        defaults.paper_trade.latency_ms,
        config.paper_trade.latency_ms,
        &["PAPER_TRADE_LATENCY_MS"],
        "backend/pine-api/src/config/partition.rs",
        0.0,
        3_600_000.0,
    );
    push_int(
        items,
        "paper_trade.command_latency_ms",
        "paper_trade",
        "Command latency",
        "Market-time delay before cancel/replace commands are acknowledged.",
        defaults.paper_trade.command_latency_ms,
        config.paper_trade.command_latency_ms,
        &["PAPER_TRADE_COMMAND_LATENCY_MS"],
        "backend/pine-api/src/config/partition.rs",
        0.0,
        3_600_000.0,
    );
    push_bool(
        items,
        "paper_trade.passive_queue_model",
        "paper_trade",
        "Passive queue model",
        "Enable conservative queue-position tracking for maker limits.",
        defaults.paper_trade.passive_queue_model,
        config.paper_trade.passive_queue_model,
        &["PAPER_TRADE_PASSIVE_QUEUE_MODEL"],
        "backend/pine-api/src/config/partition.rs",
    );
    push_bool(
        items,
        "paper_trade.allow_short",
        "paper_trade",
        "Allow short",
        "Allow short selling in the paper matcher.",
        defaults.paper_trade.allow_short,
        config.paper_trade.allow_short,
        &["PAPER_TRADE_ALLOW_SHORT"],
        "backend/pine-api/src/config/partition.rs",
    );
    push(
        items,
        spec(
            "paper_trade.fee_tiers",
            "paper_trade",
            "Fee tiers",
            "Optional rolling-volume maker/taker fee tiers.",
            GlobalSettingValueType::Json,
            json!(paper_fee_tiers(&defaults)),
            json!(paper_fee_tiers(config)),
            &["PAPER_TRADE_FEE_TIERS"],
            "backend/pine-api/src/config/partition.rs",
        )
        .restart(),
    );
    push_int(
        items,
        "paper_trade.fee_window_days",
        "paper_trade",
        "Fee window",
        "Rolling volume window for paper fee tiers in days.",
        defaults.paper_trade.fee_tier_window_days,
        config.paper_trade.fee_tier_window_days,
        &["PAPER_TRADE_FEE_WINDOW_DAYS"],
        "backend/pine-api/src/config/partition.rs",
        1.0,
        3650.0,
    );
}

fn partition_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    for (key, label, description, default, current, env, min, max) in [
        (
            "partition.maintenance_interval_secs",
            "Maintenance interval",
            "Partition maintenance interval in seconds.",
            defaults.partition.maintenance_interval_secs as i64,
            config.partition.maintenance_interval_secs as i64,
            "PINE_PARTITION_MAINTENANCE_INTERVAL_SECS",
            60.0,
            86_400.0,
        ),
        (
            "partition.ohlcv_retention_days",
            "OHLCV retention",
            "OHLCV retention window in days.",
            i64::from(defaults.partition.ohlcv_retention_days),
            i64::from(config.partition.ohlcv_retention_days),
            "PINE_OHLCV_RETENTION_DAYS",
            1.0,
            3650.0,
        ),
        (
            "partition.ticks_retention_days",
            "Ticks retention",
            "Tick-data retention window in days.",
            i64::from(defaults.partition.ticks_retention_days),
            i64::from(config.partition.ticks_retention_days),
            "PINE_TICKS_RETENTION_DAYS",
            1.0,
            3650.0,
        ),
        (
            "partition.ohlcv_lookahead_months",
            "OHLCV lookahead",
            "Future OHLCV partitions to keep ready in months.",
            i64::from(defaults.partition.ohlcv_lookahead_months),
            i64::from(config.partition.ohlcv_lookahead_months),
            "PINE_OHLCV_LOOKAHEAD_MONTHS",
            1.0,
            120.0,
        ),
        (
            "partition.ticks_lookahead_days",
            "Ticks lookahead",
            "Future tick partitions to keep ready in days.",
            i64::from(defaults.partition.ticks_lookahead_days),
            i64::from(config.partition.ticks_lookahead_days),
            "PINE_TICKS_LOOKAHEAD_DAYS",
            1.0,
            365.0,
        ),
    ] {
        push_int(
            items,
            key,
            "partition",
            label,
            description,
            default,
            current,
            &[env],
            "backend/pine-api/src/config/partition.rs",
            min,
            max,
        );
    }
    push_bool(
        items,
        "partition.archive_enabled",
        "partition",
        "Archive enabled",
        "Enable archive schema maintenance for old partitions.",
        defaults.partition.archive_enabled,
        config.partition.archive_enabled,
        &["PINE_PARTITION_ARCHIVE_ENABLED"],
        "backend/pine-api/src/config/partition.rs",
    );
    push_string(
        items,
        "partition.archive_schema",
        "partition",
        "Archive schema",
        "Postgres schema used for archived partitions.",
        defaults.partition.archive_schema.clone(),
        config.partition.archive_schema.clone(),
        &["PINE_PARTITION_ARCHIVE_SCHEMA"],
        "backend/pine-api/src/config/partition.rs",
    );
}

fn compiler_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    push_int(
        items,
        "compiler.max_lookback",
        "compiler",
        "Max lookback",
        "Default compiler max lookback.",
        defaults.compiler.max_lookback as u64,
        config.compiler.max_lookback as u64,
        &[],
        "backend/pine-api/src/config/compiler.rs",
        1.0,
        1_000_000.0,
    );
    push_bool(
        items,
        "compiler.strict_mode",
        "compiler",
        "Strict mode",
        "Default compiler strict mode.",
        defaults.compiler.strict_mode,
        config.compiler.strict_mode,
        &[],
        "backend/pine-api/src/config/compiler.rs",
    );
    push_int(
        items,
        "compiler.cache_size",
        "compiler",
        "IR cache size",
        "Default compiler IR cache size.",
        defaults.compiler.cache_size as u64,
        config.compiler.cache_size as u64,
        &[],
        "backend/pine-api/src/config/compiler.rs",
        1.0,
        1_000_000.0,
    );
    push_list(
        items,
        "compiler.library_paths",
        "compiler",
        "Library paths",
        "Pine library search paths.",
        defaults
            .compiler
            .library_paths
            .iter()
            .map(|path| path.display().to_string())
            .collect(),
        config
            .compiler
            .library_paths
            .iter()
            .map(|path| path.display().to_string())
            .collect(),
        &["PINE_LIBRARY_PATHS"],
        "backend/pine-api/src/config/compiler.rs",
    );
}

fn ai_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_secret(
        items,
        "ai.openrouter_token",
        "ai",
        "Project OpenRouter token",
        "Shared OpenRouter token used by users with ai.use_project_gateway.",
        "",
        &[
            "PINE_OPENROUTER_TOKEN",
            "PINE_OPENROUTER_API_KEY",
            "OPENROUTER_API_KEY",
            "OPENROUTER_TOKEN",
        ],
        "backend/pine-api/src/services/ai/settings.rs",
    );
    push_env_string(
        items,
        "ai.openrouter_model",
        "ai",
        "Project OpenRouter model",
        "Shared model used when routing users through the project OpenRouter token.",
        "google/gemini-2.5-pro-exp-03-25",
        &["PINE_OPENROUTER_MODEL", "OPENROUTER_MODEL"],
        "backend/pine-api/src/services/ai/settings.rs",
    );
}

fn telegram_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    push_secret(
        items,
        "telegram.bot_token",
        "telegram",
        "Default bot token",
        "Workspace default Telegram bot token.",
        json_opt(defaults.telegram.bot_token.as_deref()),
        json_opt(config.telegram.bot_token.as_deref()),
        &["PINE_TELEGRAM_BOT_TOKEN"],
        "backend/pine-api/src/config/telegram.rs",
        true,
    );
    push_string(
        items,
        "telegram.api_base_url",
        "telegram",
        "Telegram API URL",
        "Telegram Bot API base URL.",
        defaults.telegram.api_base_url.clone(),
        config.telegram.api_base_url.clone(),
        &["PINE_TELEGRAM_API_BASE_URL"],
        "backend/pine-api/src/config/telegram.rs",
    );
    push_secret(
        items,
        "telegram.control_webhook_secret",
        "telegram",
        "Control webhook secret",
        "Telegram Control webhook shared secret.",
        json_opt(defaults.telegram.control_webhook_secret.as_deref()),
        json_opt(config.telegram.control_webhook_secret.as_deref()),
        &[
            "PINE_TELEGRAM_CONTROL_WEBHOOK_SECRET",
            "TELEGRAM_CONTROL_WEBHOOK_SECRET",
        ],
        "backend/pine-api/src/config/telegram.rs",
        true,
    );
    push_bool(
        items,
        "telegram.control_polling_enabled",
        "telegram",
        "Control polling",
        "Enable Telegram Control polling loop.",
        defaults.telegram.control_polling_enabled,
        config.telegram.control_polling_enabled,
        &[
            "PINE_TELEGRAM_CONTROL_POLLING_ENABLED",
            "TELEGRAM_CONTROL_POLLING_ENABLED",
        ],
        "backend/pine-api/src/config/telegram.rs",
    );
    push_int(
        items,
        "telegram.control_polling_interval_ms",
        "telegram",
        "Polling interval",
        "Telegram Control polling interval in milliseconds.",
        defaults.telegram.control_polling_interval_ms,
        config.telegram.control_polling_interval_ms,
        &["PINE_TELEGRAM_CONTROL_POLLING_INTERVAL_MS"],
        "backend/pine-api/src/config/telegram.rs",
        250.0,
        60_000.0,
    );
    push_int(
        items,
        "telegram.control_polling_timeout_seconds",
        "telegram",
        "Polling timeout",
        "Telegram Control polling timeout in seconds.",
        defaults.telegram.control_polling_timeout_seconds,
        config.telegram.control_polling_timeout_seconds,
        &["PINE_TELEGRAM_CONTROL_POLLING_TIMEOUT_SECONDS"],
        "backend/pine-api/src/config/telegram.rs",
        1.0,
        30.0,
    );
    push_int(
        items,
        "telegram.control_polling_limit",
        "telegram",
        "Polling limit",
        "Telegram Control polling update limit.",
        defaults.telegram.control_polling_limit,
        config.telegram.control_polling_limit,
        &["PINE_TELEGRAM_CONTROL_POLLING_LIMIT"],
        "backend/pine-api/src/config/telegram.rs",
        1.0,
        100.0,
    );
}

fn speech_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
    push_bool(
        items,
        "speech.enabled",
        "speech",
        "Speech enabled",
        "Enable shared speech transcription.",
        defaults.speech.enabled,
        config.speech.enabled,
        &["SPEECH_TRANSCRIPTION_ENABLED", "TELEGRAM_VOICE_ENABLED"],
        "backend/pine-api/src/config/speech.rs",
    );
    push_string(
        items,
        "speech.provider",
        "speech",
        "Speech provider",
        "Speech transcription provider.",
        defaults.speech.provider.as_str().to_string(),
        config.speech.provider.as_str().to_string(),
        &["SPEECH_TRANSCRIPTION_PROVIDER", "TELEGRAM_VOICE_PROVIDER"],
        "backend/pine-api/src/config/speech.rs",
    );
    push_int(
        items,
        "speech.max_duration_seconds",
        "speech",
        "Max duration",
        "Maximum audio duration in seconds.",
        defaults.speech.max_duration_seconds,
        config.speech.max_duration_seconds,
        &[
            "SPEECH_TRANSCRIPTION_MAX_DURATION_SECONDS",
            "TELEGRAM_VOICE_MAX_DURATION_SECONDS",
        ],
        "backend/pine-api/src/config/speech.rs",
        1.0,
        3600.0,
    );
    push_int(
        items,
        "speech.max_bytes",
        "speech",
        "Max bytes",
        "Maximum uploaded audio bytes.",
        defaults.speech.max_bytes,
        config.speech.max_bytes,
        &["SPEECH_TRANSCRIPTION_MAX_BYTES", "TELEGRAM_VOICE_MAX_BYTES"],
        "backend/pine-api/src/config/speech.rs",
        1024.0,
        512.0 * 1024.0 * 1024.0,
    );
    push_int(
        items,
        "speech.timeout_seconds",
        "speech",
        "Timeout",
        "Speech transcription timeout in seconds.",
        defaults.speech.timeout_seconds,
        config.speech.timeout_seconds,
        &[
            "SPEECH_TRANSCRIPTION_TIMEOUT_SECONDS",
            "TELEGRAM_VOICE_TRANSCRIBE_TIMEOUT_SECONDS",
        ],
        "backend/pine-api/src/config/speech.rs",
        1.0,
        3600.0,
    );
    push_int(
        items,
        "speech.max_concurrent",
        "speech",
        "Max concurrent",
        "Maximum concurrent speech transcription jobs.",
        defaults.speech.max_concurrent as u64,
        config.speech.max_concurrent as u64,
        &[
            "SPEECH_TRANSCRIPTION_MAX_CONCURRENT",
            "TELEGRAM_VOICE_MAX_CONCURRENT",
        ],
        "backend/pine-api/src/config/speech.rs",
        1.0,
        128.0,
    );
    push_string(
        items,
        "speech.temp_dir",
        "speech",
        "Temp directory",
        "Speech transcription temporary file directory.",
        defaults.speech.temp_dir.display().to_string(),
        config.speech.temp_dir.display().to_string(),
        &["SPEECH_TRANSCRIPTION_TEMP_DIR", "TELEGRAM_VOICE_TEMP_DIR"],
        "backend/pine-api/src/config/speech.rs",
    );
    push_string(
        items,
        "speech.sidecar_url",
        "speech",
        "Sidecar URL",
        "External speech sidecar service URL.",
        defaults.speech.sidecar_url.clone(),
        config.speech.sidecar_url.clone(),
        &["SPEECH_TRANSCRIPTION_SIDECAR_URL", "WHISPER_SERVER_URL"],
        "backend/pine-api/src/config/speech.rs",
    );
    push_string(
        items,
        "speech.model",
        "speech",
        "Speech model",
        "Speech transcription model name.",
        defaults.speech.model.clone(),
        config.speech.model.clone(),
        &["SPEECH_TRANSCRIPTION_MODEL", "WHISPER_MODEL"],
        "backend/pine-api/src/config/speech.rs",
    );
    push(
        items,
        spec(
            "speech.language",
            "speech",
            "Language",
            "Optional speech transcription language.",
            GlobalSettingValueType::String,
            json_opt(defaults.speech.language.as_deref()),
            json_opt(config.speech.language.as_deref()),
            &["SPEECH_TRANSCRIPTION_LANGUAGE", "TELEGRAM_VOICE_LANGUAGE"],
            "backend/pine-api/src/config/speech.rs",
        )
        .restart(),
    );
}

fn speech_sidecar_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_string(
        items,
        "speech_sidecar.host",
        "speech_sidecar",
        "Sidecar host",
        "Local speech sidecar HTTP bind host.",
        "127.0.0.1",
        &["SPEECH_TRANSCRIPTION_HOST"],
        "tools/speech_transcription/whisper_sidecar.py",
    );
    push_env_int(
        items,
        "speech_sidecar.port",
        "speech_sidecar",
        "Sidecar port",
        "Local speech sidecar HTTP bind port.",
        5555,
        &["SPEECH_TRANSCRIPTION_PORT"],
        "tools/speech_transcription/whisper_sidecar.py",
        1.0,
        65535.0,
    );
    push_env_string(
        items,
        "speech_sidecar.device",
        "speech_sidecar",
        "Device",
        "Speech sidecar inference device.",
        "auto",
        &["SPEECH_TRANSCRIPTION_DEVICE"],
        "tools/speech_transcription/whisper_sidecar.py",
    );
    push_env_string(
        items,
        "speech_sidecar.compute_type",
        "speech_sidecar",
        "Compute type",
        "Speech sidecar faster-whisper compute type.",
        "auto",
        &["SPEECH_TRANSCRIPTION_COMPUTE_TYPE"],
        "tools/speech_transcription/whisper_sidecar.py",
    );
    push_env_string(
        items,
        "speech_sidecar.model_cache",
        "speech_sidecar",
        "Model cache",
        "Speech sidecar model cache directory.",
        "tools/speech_transcription/models",
        &["SPEECH_TRANSCRIPTION_MODEL_CACHE"],
        "tools/speech_transcription/whisper_sidecar.py",
    );
    push_env_string(
        items,
        "speech_sidecar.ffmpeg",
        "speech_sidecar",
        "FFmpeg binary",
        "FFmpeg executable used by the speech sidecar.",
        "ffmpeg",
        &["SPEECH_TRANSCRIPTION_FFMPEG"],
        "tools/speech_transcription/whisper_sidecar.py",
    );
    push_env_bool(
        items,
        "speech_sidecar.preload_model",
        "speech_sidecar",
        "Preload model",
        "Load the speech model when the sidecar starts.",
        false,
        &["SPEECH_TRANSCRIPTION_PRELOAD_MODEL"],
        "tools/speech_transcription/whisper_sidecar.py",
    );
}

fn render_settings(items: &mut Vec<GlobalSettingSpec>) {
    push_env_int(
        items,
        "render.concurrency",
        "render",
        "Render concurrency",
        "Maximum concurrent chart render jobs.",
        1,
        &["PINE_RENDER_CONCURRENCY"],
        "backend/pine-api/src/services/chart_render.rs",
        1.0,
        128.0,
    );
    push_env_string(
        items,
        "render.node",
        "render",
        "Node command",
        "Node.js command used for chart rendering.",
        "node",
        &["PINE_RENDER_NODE"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_bool(
        items,
        "render.cache_disabled",
        "render",
        "Disable render cache",
        "Disable chart-render output cache.",
        false,
        &["PINE_RENDER_CACHE_DISABLED"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_bool(
        items,
        "render.worker_disabled",
        "render",
        "Disable render worker",
        "Disable persistent chart-render worker process.",
        false,
        &["PINE_RENDER_WORKER_DISABLED"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_string(
        items,
        "render.url",
        "render",
        "Render URL",
        "Optional browser URL used instead of local frontend dist.",
        "",
        &["PINE_RENDER_URL"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_string(
        items,
        "render.browser_channel",
        "render",
        "Browser channel",
        "Playwright browser channel for chart rendering.",
        "",
        &["PINE_RENDER_BROWSER_CHANNEL"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_string(
        items,
        "render.script",
        "render",
        "Render script",
        "One-shot chart renderer script path.",
        "tools/render_chart.mjs",
        &["PINE_RENDER_SCRIPT"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_string(
        items,
        "render.worker_script",
        "render",
        "Worker script",
        "Persistent chart-render worker script path.",
        "tools/render_chart_worker.mjs",
        &["PINE_RENDER_WORKER_SCRIPT"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_string(
        items,
        "render.dist",
        "render",
        "Frontend dist",
        "Frontend dist directory used for chart rendering.",
        "frontend/dist",
        &["PINE_RENDER_DIST"],
        "backend/pine-api/src/services/chart_render.rs",
    );
    push_env_string(
        items,
        "render.cache_dir",
        "render",
        "Render cache dir",
        "Chart-render cache directory.",
        "pine-chart-render-cache",
        &["PINE_RENDER_CACHE_DIR"],
        "backend/pine-api/src/services/chart_render.rs",
    );
}

fn collector_settings(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    push_env_string_with_current(
        items,
        "collector.host",
        "collector",
        "Collector host",
        "TradingView collector bind host.",
        defaults.server.host.clone(),
        env_string_value(&["PINE_TV_COLLECTOR_HOST"], &config.server.host),
        &["PINE_TV_COLLECTOR_HOST"],
        "backend/pine-api/src/collector_service.rs",
    );
    push_env_int(
        items,
        "collector.port",
        "collector",
        "Collector port",
        "TradingView collector service port.",
        509,
        &["PINE_TV_COLLECTOR_PORT", "TV_COLLECTOR_PORT"],
        "backend/pine-api/src/collector_service.rs",
        1.0,
        65535.0,
    );
    push_env_string(
        items,
        "collector.binary",
        "collector",
        "Collector binary",
        "Optional explicit pine-tv-collector executable path.",
        "",
        &["PINE_TV_COLLECTOR_BIN"],
        "backend/pine-api/src/collector_service/binary.rs",
    );
}
