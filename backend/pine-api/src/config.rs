//! Configuration management for Pine API

use std::env;
use std::path::PathBuf;

use serde::Deserialize;

/// Server configuration
#[derive(Debug, Clone)]
pub struct ServerConfig {
    /// Host address
    pub host: String,
    /// Port number
    pub port: u16,
    /// Environment (development, production, test)
    pub environment: Environment,
}

/// Application environment
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Environment {
    /// Development mode
    Development,
    /// Production mode
    Production,
    /// Test mode
    Test,
}

impl Default for Environment {
    fn default() -> Self {
        Environment::Development
    }
}

impl std::str::FromStr for Environment {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.to_lowercase().as_str() {
            "development" | "dev" => Ok(Environment::Development),
            "production" | "prod" => Ok(Environment::Production),
            "test" => Ok(Environment::Test),
            _ => Err(format!("Unknown environment: {}", s)),
        }
    }
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            host: "0.0.0.0".to_string(),
            port: 508,
            environment: Environment::Development,
        }
    }
}

impl ServerConfig {
    /// Load configuration from environment variables
    pub fn from_env() -> Self {
        let host = env::var("PINE_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
        let port = env::var("PINE_PORT")
            .ok()
            .and_then(|p| p.parse().ok())
            .unwrap_or(508);
        let environment = env::var("PINE_ENV")
            .ok()
            .and_then(|e| e.parse().ok())
            .unwrap_or(Environment::Development);

        Self {
            host,
            port,
            environment,
        }
    }

    /// Get socket address
    pub fn socket_addr(&self) -> std::net::SocketAddr {
        format!("{}:{}", self.host, self.port)
            .parse()
            .expect("Invalid socket address")
    }

    /// Check if production mode
    pub fn is_production(&self) -> bool {
        self.environment == Environment::Production
    }
}

/// Data provider configuration
#[derive(Debug, Clone)]
pub struct DataConfig {
    /// Binance API base URL
    pub binance_api_url: String,
    /// Request timeout in seconds
    pub timeout_secs: u64,
    /// Connect timeout in seconds
    pub connect_timeout_secs: u64,
    /// Max retries for failed requests
    pub max_retries: u32,
    /// Circuit breaker failure threshold
    pub circuit_breaker_failures: u32,
    /// Circuit breaker cooldown in seconds
    pub circuit_breaker_cooldown_secs: u64,
}

impl Default for DataConfig {
    fn default() -> Self {
        Self {
            binance_api_url: "https://api.binance.com".to_string(),
            timeout_secs: 30,
            connect_timeout_secs: 10,
            max_retries: 3,
            circuit_breaker_failures: 5,
            circuit_breaker_cooldown_secs: 30,
        }
    }
}

impl DataConfig {
    /// Load from environment
    pub fn from_env() -> Self {
        let binance_api_url =
            env::var("BINANCE_API_URL").unwrap_or_else(|_| "https://api.binance.com".to_string());
        let timeout_secs = env::var("DATA_TIMEOUT_SECS")
            .ok()
            .and_then(|t| t.parse().ok())
            .unwrap_or(30);
        let connect_timeout_secs = env::var("DATA_CONNECT_TIMEOUT_SECS")
            .ok()
            .and_then(|t| t.parse().ok())
            .unwrap_or(10);
        let max_retries = env::var("DATA_MAX_RETRIES")
            .ok()
            .and_then(|r| r.parse().ok())
            .unwrap_or(3);
        let circuit_breaker_failures = env::var("DATA_CIRCUIT_BREAKER_FAILURES")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(5);
        let circuit_breaker_cooldown_secs = env::var("DATA_CIRCUIT_BREAKER_COOLDOWN_SECS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(30);

        Self {
            binance_api_url,
            timeout_secs,
            connect_timeout_secs,
            max_retries,
            circuit_breaker_failures,
            circuit_breaker_cooldown_secs,
        }
    }
}

/// Database configuration
#[derive(Debug, Clone)]
pub struct DatabaseConfig {
    /// Postgres connection string
    pub url: String,
    /// Max connections in pool
    pub max_connections: u32,
    /// Min connections in pool
    pub min_connections: u32,
    /// Connect timeout in seconds
    pub connect_timeout_secs: u64,
}

impl Default for DatabaseConfig {
    fn default() -> Self {
        Self {
            url: "postgres://postgres:postgres@localhost:5432/pine".to_string(),
            max_connections: 20,
            min_connections: 2,
            connect_timeout_secs: 10,
        }
    }
}

impl DatabaseConfig {
    /// Load database config from environment variables
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(url) = env::var("DATABASE_URL") {
            if !url.trim().is_empty() {
                config.url = url;
            }
        }
        if let Ok(value) = env::var("DATABASE_MAX_CONNECTIONS") {
            if let Ok(parsed) = value.parse::<u32>() {
                config.max_connections = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("DATABASE_MIN_CONNECTIONS") {
            if let Ok(parsed) = value.parse::<u32>() {
                config.min_connections = parsed.min(config.max_connections);
            }
        }
        if let Ok(value) = env::var("DATABASE_CONNECT_TIMEOUT_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.connect_timeout_secs = parsed.max(1);
            }
        }
        config
    }
}

/// Compiler configuration
#[derive(Debug, Clone)]
pub struct CompilerConfig {
    /// Max lookback period
    pub max_lookback: usize,
    /// Enable strict mode
    pub strict_mode: bool,
    /// IR cache size
    pub cache_size: usize,
    /// Library search paths
    pub library_paths: Vec<PathBuf>,
}

impl Default for CompilerConfig {
    fn default() -> Self {
        Self {
            max_lookback: 5000,
            strict_mode: false,
            cache_size: 100,
            library_paths: Vec::new(),
        }
    }
}

impl CompilerConfig {
    /// Load compiler config from environment variables
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(paths) = env::var("PINE_LIBRARY_PATHS") {
            config.library_paths = env::split_paths(&paths).collect();
        }
        config
    }
}

/// Authentication configuration
#[derive(Debug, Clone)]
pub struct AuthConfig {
    /// JWT secret (HMAC)
    pub jwt_secret: String,
    /// Access token TTL in minutes
    pub access_ttl_minutes: i64,
    /// Refresh token TTL in days
    pub refresh_ttl_days: i64,
}

impl Default for AuthConfig {
    fn default() -> Self {
        Self {
            jwt_secret: "dev-secret-change-me".to_string(),
            access_ttl_minutes: 15,
            refresh_ttl_days: 30,
        }
    }
}

impl AuthConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("AUTH_JWT_SECRET") {
            if !value.trim().is_empty() {
                config.jwt_secret = value;
            }
        }
        if let Ok(value) = env::var("AUTH_ACCESS_TTL_MINUTES") {
            if let Ok(parsed) = value.parse::<i64>() {
                config.access_ttl_minutes = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("AUTH_REFRESH_TTL_DAYS") {
            if let Ok(parsed) = value.parse::<i64>() {
                config.refresh_ttl_days = parsed.max(1);
            }
        }
        config
    }
}

/// OAuth configuration
#[derive(Debug, Clone)]
pub struct OAuthConfig {
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<String>,
    pub google_redirect_url: Option<String>,
}

impl Default for OAuthConfig {
    fn default() -> Self {
        Self {
            google_client_id: None,
            google_client_secret: None,
            google_redirect_url: None,
        }
    }
}

impl OAuthConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_GOOGLE_OAUTH_CLIENT_ID") {
            if !value.trim().is_empty() {
                config.google_client_id = Some(value);
            }
        }
        if let Ok(value) = env::var("PINE_GOOGLE_OAUTH_CLIENT_SECRET") {
            if !value.trim().is_empty() {
                config.google_client_secret = Some(value);
            }
        }
        if let Ok(value) = env::var("PINE_GOOGLE_OAUTH_REDIRECT_URL") {
            if !value.trim().is_empty() {
                config.google_redirect_url = Some(value);
            }
        }
        config
    }
}

/// Telegram delivery configuration
#[derive(Debug, Clone)]
pub struct TelegramConfig {
    pub bot_token: Option<String>,
    pub api_base_url: String,
}

impl Default for TelegramConfig {
    fn default() -> Self {
        Self {
            bot_token: None,
            api_base_url: "https://api.telegram.org".to_string(),
        }
    }
}

impl TelegramConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_TELEGRAM_BOT_TOKEN") {
            if !value.trim().is_empty() {
                config.bot_token = Some(value);
            }
        }
        if let Ok(value) = env::var("PINE_TELEGRAM_API_BASE_URL") {
            if !value.trim().is_empty() {
                config.api_base_url = value;
            }
        }
        config
    }
}

/// Realtime configuration
#[derive(Debug, Clone)]
pub struct RealtimeConfig {
    /// Session TTL in seconds (None = disabled)
    pub session_ttl_secs: Option<u64>,
    /// Max updates per second per session (None = disabled)
    pub rate_limit_per_sec: Option<u32>,
}

impl Default for RealtimeConfig {
    fn default() -> Self {
        Self {
            session_ttl_secs: None,
            rate_limit_per_sec: None,
        }
    }
}

impl RealtimeConfig {
    /// Load realtime config from environment variables
    pub fn from_env() -> Self {
        let ttl = env::var("PINE_REALTIME_SESSION_TTL_SECS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .filter(|v| *v > 0);
        let rate_limit = env::var("PINE_REALTIME_RATE_LIMIT_PER_SEC")
            .ok()
            .and_then(|v| v.parse::<u32>().ok())
            .filter(|v| *v > 0);
        Self {
            session_ttl_secs: ttl,
            rate_limit_per_sec: rate_limit,
        }
    }
}

/// API security/limits configuration
#[derive(Debug, Clone)]
pub struct ApiLimitsConfig {
    /// Global rate limit per second (None = disabled)
    pub rate_limit_per_sec: Option<u64>,
    /// Request body size limit in bytes
    pub max_body_bytes: u64,
    /// Per-request timeout in seconds
    pub timeout_secs: u64,
}

impl Default for ApiLimitsConfig {
    fn default() -> Self {
        Self {
            rate_limit_per_sec: None,
            max_body_bytes: 2 * 1024 * 1024,
            timeout_secs: 30,
        }
    }
}

impl ApiLimitsConfig {
    /// Load API limits from environment variables
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_API_RATE_LIMIT_PER_SEC") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.rate_limit_per_sec = Some(parsed.max(1));
            }
        }
        if let Ok(value) = env::var("PINE_API_MAX_BODY_BYTES") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.max_body_bytes = parsed.max(1024);
            }
        }
        if let Ok(value) = env::var("PINE_API_TIMEOUT_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.timeout_secs = parsed.max(1);
            }
        }
        config
    }
}

/// Paper trade configuration
#[derive(Debug, Clone)]
pub struct PaperTradeSettings {
    /// Default maker fee (basis points)
    pub maker_fee_bps: f64,
    /// Default taker fee (basis points)
    pub taker_fee_bps: f64,
    /// Default slippage (basis points)
    pub slippage_bps: f64,
    /// Allow short selling (spot should be false)
    pub allow_short: bool,
    /// Optional fee tiers based on rolling volume
    pub fee_tiers: Vec<PaperFeeTier>,
    /// Rolling fee tier window in days
    pub fee_tier_window_days: u64,
}

impl Default for PaperTradeSettings {
    fn default() -> Self {
        Self {
            maker_fee_bps: 10.0,
            taker_fee_bps: 10.0,
            slippage_bps: 0.0,
            allow_short: true,
            fee_tiers: Vec::new(),
            fee_tier_window_days: 30,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct PaperFeeTier {
    pub min_volume: f64,
    pub maker_fee_bps: f64,
    pub taker_fee_bps: f64,
}

/// Redis configuration
#[derive(Debug, Clone)]
pub struct RedisConfig {
    pub url: Option<String>,
    pub key_prefix: String,
    pub connect_timeout_secs: u64,
}

impl Default for RedisConfig {
    fn default() -> Self {
        Self {
            url: None,
            key_prefix: "pine".to_string(),
            connect_timeout_secs: 2,
        }
    }
}

impl RedisConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_REDIS_URL") {
            if !value.trim().is_empty() {
                config.url = Some(value);
            }
        }
        if let Ok(value) = env::var("PINE_REDIS_KEY_PREFIX") {
            if !value.trim().is_empty() {
                config.key_prefix = value;
            }
        }
        if let Ok(value) = env::var("PINE_REDIS_CONNECT_TIMEOUT_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.connect_timeout_secs = parsed.max(1);
            }
        }
        config
    }
}

/// Cache configuration
#[derive(Debug, Clone)]
pub struct CacheConfig {
    pub exchange_info_ttl_secs: u64,
    pub symbol_meta_ttl_secs: u64,
    pub ohlcv_ttl_secs: u64,
    pub ticks_ttl_secs: u64,
    pub backtest_ttl_secs: u64,
    pub cleanup_interval_secs: u64,
    pub local_max_entries: usize,
}

impl Default for CacheConfig {
    fn default() -> Self {
        Self {
            exchange_info_ttl_secs: 600,
            symbol_meta_ttl_secs: 24 * 60 * 60,
            ohlcv_ttl_secs: 10,
            ticks_ttl_secs: 2,
            backtest_ttl_secs: 30,
            cleanup_interval_secs: 300,
            local_max_entries: 10_000,
        }
    }
}

impl CacheConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_CACHE_EXCHANGE_INFO_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.exchange_info_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_SYMBOL_META_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.symbol_meta_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_OHLCV_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.ohlcv_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_TICKS_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.ticks_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_BACKTEST_TTL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.backtest_ttl_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_CLEANUP_INTERVAL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.cleanup_interval_secs = parsed;
            }
        }
        if let Ok(value) = env::var("PINE_CACHE_LOCAL_MAX_ENTRIES") {
            if let Ok(parsed) = value.parse::<usize>() {
                config.local_max_entries = parsed.max(1);
            }
        }
        config
    }
}

/// Partitioning configuration for market data tables
#[derive(Debug, Clone)]
pub struct PartitionConfig {
    pub maintenance_interval_secs: u64,
    pub ohlcv_retention_days: i32,
    pub ticks_retention_days: i32,
    pub ohlcv_lookahead_months: i32,
    pub ticks_lookahead_days: i32,
    pub archive_enabled: bool,
    pub archive_schema: String,
}

impl Default for PartitionConfig {
    fn default() -> Self {
        Self {
            maintenance_interval_secs: 3600,
            ohlcv_retention_days: 365,
            ticks_retention_days: 30,
            ohlcv_lookahead_months: 3,
            ticks_lookahead_days: 7,
            archive_enabled: true,
            archive_schema: "archive".to_string(),
        }
    }
}

impl PartitionConfig {
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(value) = env::var("PINE_PARTITION_MAINTENANCE_INTERVAL_SECS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.maintenance_interval_secs = parsed.max(60);
            }
        }
        if let Ok(value) = env::var("PINE_OHLCV_RETENTION_DAYS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ohlcv_retention_days = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_TICKS_RETENTION_DAYS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ticks_retention_days = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_OHLCV_LOOKAHEAD_MONTHS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ohlcv_lookahead_months = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_TICKS_LOOKAHEAD_DAYS") {
            if let Ok(parsed) = value.parse::<i32>() {
                config.ticks_lookahead_days = parsed.max(1);
            }
        }
        if let Ok(value) = env::var("PINE_PARTITION_ARCHIVE_ENABLED") {
            let normalized = value.trim().to_ascii_lowercase();
            config.archive_enabled = matches!(normalized.as_str(), "1" | "true" | "yes" | "on");
        }
        if let Ok(value) = env::var("PINE_PARTITION_ARCHIVE_SCHEMA") {
            if !value.trim().is_empty() {
                config.archive_schema = value;
            }
        }
        config
    }
}

impl PaperTradeSettings {
    /// Load paper trade config from environment variables
    pub fn from_env() -> Self {
        let mut settings = Self::default();
        if let Ok(value) = env::var("PAPER_TRADE_MAKER_FEE_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.maker_fee_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_TAKER_FEE_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.taker_fee_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_SLIPPAGE_BPS") {
            if let Ok(parsed) = value.parse::<f64>() {
                settings.slippage_bps = parsed.max(0.0);
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_ALLOW_SHORT") {
            let normalized = value.trim().to_ascii_lowercase();
            settings.allow_short = matches!(normalized.as_str(), "1" | "true" | "yes" | "on");
        }
        if let Ok(value) = env::var("PAPER_TRADE_FEE_TIERS") {
            if let Ok(parsed) = serde_json::from_str::<Vec<PaperFeeTier>>(&value) {
                settings.fee_tiers = parsed;
            }
        }
        if let Ok(value) = env::var("PAPER_TRADE_FEE_WINDOW_DAYS") {
            if let Ok(parsed) = value.parse::<u64>() {
                settings.fee_tier_window_days = parsed.max(1);
            }
        }
        settings
    }
}

/// Full application configuration
#[derive(Debug, Clone)]
pub struct AppConfig {
    /// Server settings
    pub server: ServerConfig,
    /// Data provider settings
    pub data: DataConfig,
    /// Database settings
    pub database: DatabaseConfig,
    /// Compiler settings
    pub compiler: CompilerConfig,
    /// Authentication settings
    pub auth: AuthConfig,
    /// OAuth settings
    pub oauth: OAuthConfig,
    /// Telegram delivery settings
    pub telegram: TelegramConfig,
    /// Realtime settings
    pub realtime: RealtimeConfig,
    /// Paper trade settings
    pub paper_trade: PaperTradeSettings,
    /// API limits
    pub api_limits: ApiLimitsConfig,
    /// Redis settings
    pub redis: RedisConfig,
    /// Cache settings
    pub cache: CacheConfig,
    /// Partitioning settings
    pub partition: PartitionConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server: ServerConfig::default(),
            data: DataConfig::default(),
            database: DatabaseConfig::default(),
            compiler: CompilerConfig::default(),
            auth: AuthConfig::default(),
            oauth: OAuthConfig::default(),
            telegram: TelegramConfig::default(),
            realtime: RealtimeConfig::default(),
            paper_trade: PaperTradeSettings::default(),
            api_limits: ApiLimitsConfig::default(),
            redis: RedisConfig::default(),
            cache: CacheConfig::default(),
            partition: PartitionConfig::default(),
        }
    }
}

impl AppConfig {
    /// Load full configuration from environment
    pub fn from_env() -> Self {
        Self {
            server: ServerConfig::from_env(),
            data: DataConfig::from_env(),
            database: DatabaseConfig::from_env(),
            compiler: CompilerConfig::from_env(),
            auth: AuthConfig::from_env(),
            oauth: OAuthConfig::from_env(),
            telegram: TelegramConfig::from_env(),
            realtime: RealtimeConfig::from_env(),
            paper_trade: PaperTradeSettings::from_env(),
            api_limits: ApiLimitsConfig::from_env(),
            redis: RedisConfig::from_env(),
            cache: CacheConfig::from_env(),
            partition: PartitionConfig::from_env(),
        }
    }
}
