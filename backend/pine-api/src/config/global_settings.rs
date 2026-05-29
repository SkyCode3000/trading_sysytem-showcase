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
    oauth_settings(&mut items, &defaults, config);
    realtime_settings(&mut items, &defaults, config);
    paper_trade_settings(&mut items, &defaults, config);
    partition_settings(&mut items, &defaults, config);
    compiler_settings(&mut items, &defaults, config);
    telegram_settings(&mut items, &defaults, config);
    speech_settings(&mut items, &defaults, config);
    speech_sidecar_settings(&mut items);
    render_settings(&mut items);
    collector_settings(&mut items, &defaults, config);
    runtime_process_settings(&mut items);
    data_runtime_settings(&mut items);
    optimizer_runtime_settings(&mut items);
    green_launch_settings(&mut items);
    diagnostics_settings(&mut items, &defaults, config);
    tradingview_runtime_settings(&mut items);
    gpu_runtime_settings(&mut items);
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
            default
                .map(|value| json!(value.into()))
                .unwrap_or(Value::Null),
            current
                .map(|value| json!(value.into()))
                .unwrap_or(Value::Null),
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
fn push_env_int(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: i64,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) {
    push_int(
        items,
        key,
        category,
        label,
        description,
        default,
        env_i64_value(env_vars, default),
        env_vars,
        source_file,
        min,
        max,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_number(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: f64,
    env_vars: &[&str],
    source_file: &str,
    min: f64,
    max: f64,
) {
    push_number(
        items,
        key,
        category,
        label,
        description,
        default,
        env_f64_value(env_vars, default),
        env_vars,
        source_file,
        min,
        max,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_bool(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: bool,
    env_vars: &[&str],
    source_file: &str,
) {
    push_bool(
        items,
        key,
        category,
        label,
        description,
        default,
        env_bool_value(env_vars, default),
        env_vars,
        source_file,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_string(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: &str,
    env_vars: &[&str],
    source_file: &str,
) {
    push_string(
        items,
        key,
        category,
        label,
        description,
        default.to_string(),
        env_string_value(env_vars, default),
        env_vars,
        source_file,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_string_with_current(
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
    push_string(
        items,
        key,
        category,
        label,
        description,
        default,
        current,
        env_vars,
        source_file,
    );
}

#[allow(clippy::too_many_arguments)]
fn push_env_list(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: &[&str],
    env_vars: &[&str],
    source_file: &str,
) {
    let default = default
        .iter()
        .map(|item| (*item).to_string())
        .collect::<Vec<_>>();
    let current = first_env_value(env_vars)
        .map(|value| parse_string_list(&value))
        .filter(|items| !items.is_empty())
        .unwrap_or_else(|| default.clone());
    push_list(
        items,
        key,
        category,
        label,
        description,
        default,
        current,
        env_vars,
        source_file,
    );
}

fn push_env_secret(
    items: &mut Vec<GlobalSettingSpec>,
    key: &str,
    category: &str,
    label: &str,
    description: &str,
    default: &str,
    env_vars: &[&str],
    source_file: &str,
) {
    push_secret(
        items,
        key,
        category,
        label,
        description,
        json!(default),
        json!(env_string_value(env_vars, default)),
        env_vars,
        source_file,
        true,
    );
}

fn env_string_value(env_vars: &[&str], default: &str) -> String {
    first_env_value(env_vars).unwrap_or_else(|| default.to_string())
}

fn env_i64_value(env_vars: &[&str], default: i64) -> i64 {
    first_env_value(env_vars)
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(default)
}

fn env_f64_value(env_vars: &[&str], default: f64) -> f64 {
    first_env_value(env_vars)
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite())
        .unwrap_or(default)
}

fn env_bool_value(env_vars: &[&str], default: bool) -> bool {
    first_env_value(env_vars)
        .and_then(|value| parse_bool_env_value(&value))
        .unwrap_or(default)
}

fn first_env_value(env_vars: &[&str]) -> Option<String> {
    env_vars.iter().find_map(|name| {
        std::env::var(name)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    })
}

fn parse_bool_env_value(value: &str) -> Option<bool> {
    match value.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" | "enabled" => Some(true),
        "0" | "false" | "no" | "off" | "disabled" => Some(false),
        _ => None,
    }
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
        assert!(items
            .iter()
            .any(|item| item.key == "deploy.ssh_password" && item.secret));
        assert!(items.iter().any(|item| {
            item.key == "oauth.google_client_secret"
                && item.secret
                && item
                    .env_vars
                    .contains(&"PINE_GOOGLE_OAUTH_CLIENT_SECRET".to_string())
        }));
        assert!(items.iter().any(|item| item.key == "render.worker_script"));
        assert!(items.iter().any(|item| {
            item.key == "collector.port" && item.env_vars.contains(&"TV_COLLECTOR_PORT".to_string())
        }));
        assert!(items
            .iter()
            .any(|item| item.key == "runtime.compile_isolate"));
        assert!(items
            .iter()
            .any(|item| item.key == "control.green_launch_symbols"));
        assert!(items
            .iter()
            .any(|item| item.key == "diagnostics.cpu_strategy_trace"));
        assert!(items.iter().any(|item| item.key == "logging.rust_log"));
        assert!(items
            .iter()
            .any(|item| item.key == "observability.server_log_history_limit"));
        assert!(items
            .iter()
            .any(|item| item.key == "observability.sql_query_history_limit"));
        assert!(items.iter().any(|item| item.key == "speech_sidecar.port"));
        assert!(items
            .iter()
            .any(|item| item.key == "gpu.cuda_arch" && item.default_value == json!("compute_52")));
        assert!(items
            .iter()
            .any(|item| item.key == "deploy.postgres_password" && item.secret));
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
