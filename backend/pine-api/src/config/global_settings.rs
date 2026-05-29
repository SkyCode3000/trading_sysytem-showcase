use super::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GlobalSettingValueType {
    Boolean,
    Integer,
    Number,
    String,
    StringList,
    Json,
    SecretString,
}

impl GlobalSettingValueType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Boolean => "boolean",
            Self::Integer => "integer",
            Self::Number => "number",
            Self::String => "string",
            Self::StringList => "string_list",
            Self::Json => "json",
            Self::SecretString => "secret_string",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct GlobalSettingSpec {
    pub key: String,
    pub category: String,
    pub label: String,
    pub description: String,
    pub value_type: GlobalSettingValueType,
    pub env_vars: Vec<String>,
    pub source_file: String,
    pub default_value: Value,
    pub env_value: Value,
    pub editable: bool,
    pub restart_required: bool,
    pub secret: bool,
    pub min: Option<f64>,
    pub max: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GlobalSettingMutationRequest {
    pub value: Value,
    #[serde(default)]
    pub note: Option<String>,
}

pub fn global_setting_specs(config: &AppConfig) -> Vec<GlobalSettingSpec> {
    let defaults = AppConfig::default();
    let mut items = Vec::new();

    push(
        &mut items,
        spec(
            "server.host",
            "server",
            "Server host",
            "HTTP bind host used by the API process.",
            GlobalSettingValueType::String,
            json!(defaults.server.host),
            json!(config.server.host),
            &["PINE_HOST"],
            "backend/pine-api/src/config/server.rs",
        )
        .restart(),
    );
    push(
        &mut items,
        spec(
            "server.port",
            "server",
            "Server port",
            "HTTP bind port used by the API process.",
            GlobalSettingValueType::Integer,
            json!(defaults.server.port),
            json!(config.server.port),
            &["PINE_PORT"],
            "backend/pine-api/src/config/server.rs",
        )
        .range(1.0, 65535.0)
        .restart(),
    );
    push(
        &mut items,
        spec(
            "server.environment",
            "server",
            "Environment",
            "Runtime environment profile.",
            GlobalSettingValueType::String,
            json!(environment_label(defaults.server.environment)),
            json!(environment_label(config.server.environment)),
            &["PINE_ENV"],
            "backend/pine-api/src/config/server.rs",
        )
        .restart(),
    );

    push_secret(
        &mut items,
        "database.url",
        "database",
        "Database URL",
        "Postgres connection string.",
        json!(defaults.database.url),
        json!(config.database.url),
        &["DATABASE_URL"],
        "backend/pine-api/src/config/database.rs",
        false,
    );
    push_int(
        &mut items,
        "database.max_connections",
        "database",
        "Max DB connections",
        "Maximum Postgres pool connections.",
        defaults.database.max_connections,
        config.database.max_connections,
        &["DATABASE_MAX_CONNECTIONS"],
        "backend/pine-api/src/config/database.rs",
        1.0,
        500.0,
    );
    push_int(
        &mut items,
        "database.min_connections",
        "database",
        "Min DB connections",
        "Minimum Postgres pool connections.",
        defaults.database.min_connections,
        config.database.min_connections,
        &["DATABASE_MIN_CONNECTIONS"],
        "backend/pine-api/src/config/database.rs",
        0.0,
        500.0,
    );
    push_int(
        &mut items,
        "database.connect_timeout_secs",
        "database",
        "DB connect timeout",
        "Postgres connection timeout in seconds.",
        defaults.database.connect_timeout_secs,
        config.database.connect_timeout_secs,
        &["DATABASE_CONNECT_TIMEOUT_SECS"],
        "backend/pine-api/src/config/database.rs",
        1.0,
        300.0,
    );

    push_secret(
        &mut items,
        "auth.jwt_secret",
        "auth",
        "JWT secret",
        "HMAC signing secret for access and refresh tokens.",
        json!(defaults.auth.jwt_secret),
        json!(config.auth.jwt_secret),
        &["AUTH_JWT_SECRET"],
        "backend/pine-api/src/config/auth.rs",
        true,
    );
    push_int(
        &mut items,
        "auth.access_ttl_minutes",
        "auth",
        "Access token TTL",
        "Access token lifetime in minutes.",
        defaults.auth.access_ttl_minutes,
        config.auth.access_ttl_minutes,
        &["AUTH_ACCESS_TTL_MINUTES"],
        "backend/pine-api/src/config/auth.rs",
        1.0,
        1440.0,
    );
    push_int(
        &mut items,
        "auth.refresh_ttl_days",
        "auth",
        "Refresh token TTL",
        "Refresh token lifetime in days.",
        defaults.auth.refresh_ttl_days,
        config.auth.refresh_ttl_days,
        &["AUTH_REFRESH_TTL_DAYS"],
        "backend/pine-api/src/config/auth.rs",
        1.0,
        365.0,
    );

    push_string(
        &mut items,
        "data.binance_api_url",
        "market_data",
        "Binance API URL",
        "Primary Binance-compatible public API base URL.",
        defaults.data.binance_api_url.clone(),
        config.data.binance_api_url.clone(),
        &["BINANCE_API_URL"],
        "backend/pine-api/src/config/data.rs",
    );
    push_list(
        &mut items,
        "data.binance_api_fallback_urls",
        "market_data",
        "Binance fallback URLs",
        "Failover Binance-compatible public API base URLs.",
        defaults.data.binance_api_fallback_urls.clone(),
        config.data.binance_api_fallback_urls.clone(),
        &["BINANCE_API_FALLBACK_URLS"],
        "backend/pine-api/src/config/data.rs",
    );
    push_int(
        &mut items,
        "data.timeout_secs",
        "market_data",
        "Data timeout",
        "Market-data request timeout in seconds.",
        defaults.data.timeout_secs,
        config.data.timeout_secs,
        &["DATA_TIMEOUT_SECS"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        300.0,
    );
    push_int(
        &mut items,
        "data.connect_timeout_secs",
        "market_data",
        "Data connect timeout",
        "Market-data connection timeout in seconds.",
        defaults.data.connect_timeout_secs,
        config.data.connect_timeout_secs,
        &["DATA_CONNECT_TIMEOUT_SECS"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        120.0,
    );
    push_int(
        &mut items,
        "data.max_retries",
        "market_data",
        "Data retries",
        "Maximum retry attempts for market-data requests.",
        defaults.data.max_retries,
        config.data.max_retries,
        &["DATA_MAX_RETRIES"],
        "backend/pine-api/src/config/data.rs",
        0.0,
        20.0,
    );
    push_int(
        &mut items,
        "data.circuit_breaker_failures",
        "market_data",
        "Circuit failures",
        "Failure threshold before market-data circuit breaker cooldown.",
        defaults.data.circuit_breaker_failures,
        config.data.circuit_breaker_failures,
        &["DATA_CIRCUIT_BREAKER_FAILURES"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        100.0,
    );
    push_int(
        &mut items,
        "data.circuit_breaker_cooldown_secs",
        "market_data",
        "Circuit cooldown",
        "Market-data circuit breaker cooldown in seconds.",
        defaults.data.circuit_breaker_cooldown_secs,
        config.data.circuit_breaker_cooldown_secs,
        &["DATA_CIRCUIT_BREAKER_COOLDOWN_SECS"],
        "backend/pine-api/src/config/data.rs",
        1.0,
        3600.0,
    );

    cache_settings(&mut items, &defaults, config);
    redis_settings(&mut items, &defaults, config);
    api_limit_settings(&mut items, &defaults, config);
    realtime_settings(&mut items, &defaults, config);
    paper_trade_settings(&mut items, &defaults, config);
    partition_settings(&mut items, &defaults, config);
    compiler_settings(&mut items, &defaults, config);
    telegram_settings(&mut items, &defaults, config);
    speech_settings(&mut items, &defaults, config);
    frontend_and_deploy_settings(&mut items);

    items.sort_by(|left, right| {
        left.category
            .cmp(&right.category)
            .then_with(|| left.key.cmp(&right.key))
    });
    items
}

pub fn find_global_setting_spec(key: &str, config: &AppConfig) -> Option<GlobalSettingSpec> {
    global_setting_specs(config)
        .into_iter()
        .find(|item| item.key == key)
}

pub fn normalize_global_setting_value(
    spec: &GlobalSettingSpec,
    value: Value,
) -> Result<Value, String> {
    let normalized = match spec.value_type {
        GlobalSettingValueType::Boolean => value
            .as_bool()
            .map(Value::Bool)
            .ok_or_else(|| "Expected boolean value".to_string())?,
        GlobalSettingValueType::Integer => {
            let number = read_i64(&value).ok_or_else(|| "Expected integer value".to_string())?;
            validate_range(spec, number as f64)?;
            json!(number)
        }
        GlobalSettingValueType::Number => {
            let number = value
                .as_f64()
                .filter(|item| item.is_finite())
                .ok_or_else(|| "Expected finite number value".to_string())?;
            validate_range(spec, number)?;
            json!(number)
        }
        GlobalSettingValueType::String | GlobalSettingValueType::SecretString => {
            let text = value
                .as_str()
                .map(str::trim)
                .filter(|item| !item.is_empty())
                .ok_or_else(|| "Expected non-empty string value".to_string())?;
            json!(text)
        }
        GlobalSettingValueType::StringList => {
            if let Some(items) = value.as_array() {
                let parsed = items
                    .iter()
                    .map(|item| {
                        item.as_str()
                            .map(str::trim)
                            .filter(|value| !value.is_empty())
                            .map(str::to_string)
                            .ok_or_else(|| "Expected every list item to be a string".to_string())
                    })
                    .collect::<Result<Vec<_>, _>>()?;
                json!(parsed)
            } else if let Some(text) = value.as_str() {
                json!(parse_string_list(text))
            } else {
                return Err("Expected string list value".to_string());
            }
        }
        GlobalSettingValueType::Json => value,
    };
    Ok(normalized)
}

fn validate_range(spec: &GlobalSettingSpec, number: f64) -> Result<(), String> {
    if let Some(min) = spec.min {
        if number < min {
            return Err(format!("Value must be at least {min}"));
        }
    }
    if let Some(max) = spec.max {
        if number > max {
            return Err(format!("Value must be at most {max}"));
        }
    }
    Ok(())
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

fn api_limit_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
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

fn partition_settings(items: &mut Vec<GlobalSettingSpec>, defaults: &AppConfig, config: &AppConfig) {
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
            "deploy.frontend_port",
            "deploy",
            "Frontend port",
            "Frontend dev/deploy port from deploy env files.",
            "FRONTEND_PORT",
            "507",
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
            "",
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
            "",
            "deploy/ubuntu/remote.env",
            false,
        ),
        (
            "deploy.remote_dir",
            "deploy",
            "Remote directory",
            "Deployment target directory.",
            "REMOTE_DIR",
            "",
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
}

fn push(items: &mut Vec<GlobalSettingSpec>, item: GlobalSettingSpec) {
    items.push(item);
}

#[allow(clippy::too_many_arguments)]
fn push_int<T>(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: T,
    current: T,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) where
    T: Into<i128> + Copy,
{
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Integer,
            json!(default.into()),
            json!(current.into()),
            env_vars,
            source_file,
        )
        .range(min, max)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_optional_int<T>(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: Option<T>,
    current: Option<T>,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) where
    T: Into<u64> + Copy,
{
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Integer,
            default.map(|value| json!(value.into())).unwrap_or(Value::Null),
            current.map(|value| json!(value.into())).unwrap_or(Value::Null),
            env_vars,
            source_file,
        )
        .range(min, max)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_number(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: f64,
    current: f64,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Number,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .range(min, max)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_bool(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: bool,
    current: bool,
    env_vars: &[&str],
    source_file: &str,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::Boolean,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_string(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: String,
    current: String,
    env_vars: &[&str],
    source_file: &str,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::String,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_list(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: Vec<String>,
    current: Vec<String>,
    env_vars: &[&str],
    source_file: &str,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::StringList,
            json!(default),
            json!(current),
            env_vars,
            source_file,
        )
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn push_secret(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: Value,
    current: Value,
    env_vars: &[&str],
    source_file: &str,
    editable: bool,
) {
    push(
        items,
        spec(
            key,
            category,
            label,
            description,
            GlobalSettingValueType::SecretString,
            default,
            current,
            env_vars,
            source_file,
        )
        .with_secret(true)
        .with_editable(editable)
        .restart(),
    );
}

#[allow(clippy::too_many_arguments)]
fn spec(
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    value_type: GlobalSettingValueType,
    default_value: Value,
    env_value: Value,
    env_vars: &[&str],
    source_file: &str,
) -> GlobalSettingSpec {
    GlobalSettingSpec {
        key: key.to_string(),
        category: category.to_string(),
        label: label.to_string(),
        description: description.to_string(),
        value_type,
        env_vars: env_vars.iter().map(|item| (*item).to_string()).collect(),
        source_file: source_file.to_string(),
        default_value,
        env_value,
        editable: true,
        restart_required: false,
        secret: false,
        min: None,
        max: None,
    }
}

impl GlobalSettingSpec {
    fn range(mut self, min: f64, max: f64) -> Self {
        self.min = Some(min);
        self.max = Some(max);
        self
    }

    fn restart(mut self) -> Self {
        self.restart_required = true;
        self
    }

    fn with_secret(mut self, secret: bool) -> Self {
        self.secret = secret;
        self
    }

    fn with_editable(mut self, editable: bool) -> Self {
        self.editable = editable;
        self
    }
}

fn environment_label(environment: Environment) -> &'static str {
    match environment {
        Environment::Development => "development",
        Environment::Production => "production",
        Environment::Test => "test",
    }
}

fn json_opt(value: Option<&str>) -> Value {
    value.map(|item| json!(item)).unwrap_or(Value::Null)
}

fn read_i64(value: &Value) -> Option<i64> {
    value.as_i64().or_else(|| value.as_u64()?.try_into().ok())
}

fn parse_string_list(value: &str) -> Vec<String> {
    value
        .split([',', '\n'])
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
        .collect()
}

fn paper_fee_tiers(config: &AppConfig) -> Vec<Value> {
    config
        .paper_trade
        .fee_tiers
        .iter()
        .map(|tier| {
            json!({
                "min_volume": tier.min_volume,
                "maker_fee_bps": tier.maker_fee_bps,
                "taker_fee_bps": tier.taker_fee_bps,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn global_settings_catalog_includes_env_file_and_core_defaults() {
        let config = AppConfig::default();
        let items = global_setting_specs(&config);

        assert!(items.iter().any(|item| item.key == "server.port"));
        assert!(items.iter().any(|item| item.key == "frontend.api_url"));
        assert!(items.iter().any(|item| item.key == "deploy.ssh_password" && item.secret));
    }

    #[test]
    fn normalizes_string_list_from_comma_or_newline_text() {
        let config = AppConfig::default();
        let spec = find_global_setting_spec("data.binance_api_fallback_urls", &config).unwrap();

        let value = normalize_global_setting_value(&spec, json!("https://a.test\nhttps://b.test"))
            .expect("valid list");

        assert_eq!(value, json!(["https://a.test", "https://b.test"]));
    }

    #[test]
    fn rejects_out_of_range_integer_values() {
        let config = AppConfig::default();
        let spec = find_global_setting_spec("server.port", &config).unwrap();

        let error = normalize_global_setting_value(&spec, json!(80_000)).unwrap_err();

        assert!(error.contains("at most"));
    }
}
