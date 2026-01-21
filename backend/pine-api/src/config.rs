//! Configuration management for Pine API

use std::env;
use std::path::PathBuf;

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
            port: 3001,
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
            .unwrap_or(3001);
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
    /// Max retries for failed requests
    pub max_retries: u32,
}

impl Default for DataConfig {
    fn default() -> Self {
        Self {
            binance_api_url: "https://api.binance.com".to_string(),
            timeout_secs: 30,
            max_retries: 3,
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
        let max_retries = env::var("DATA_MAX_RETRIES")
            .ok()
            .and_then(|r| r.parse().ok())
            .unwrap_or(3);

        Self {
            binance_api_url,
            timeout_secs,
            max_retries,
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
}

impl Default for PaperTradeSettings {
    fn default() -> Self {
        Self {
            maker_fee_bps: 10.0,
            taker_fee_bps: 10.0,
            slippage_bps: 0.0,
            allow_short: false,
        }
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
    /// Realtime settings
    pub realtime: RealtimeConfig,
    /// Paper trade settings
    pub paper_trade: PaperTradeSettings,
    /// API limits
    pub api_limits: ApiLimitsConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server: ServerConfig::default(),
            data: DataConfig::default(),
            database: DatabaseConfig::default(),
            compiler: CompilerConfig::default(),
            auth: AuthConfig::default(),
            realtime: RealtimeConfig::default(),
            paper_trade: PaperTradeSettings::default(),
            api_limits: ApiLimitsConfig::default(),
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
            realtime: RealtimeConfig::from_env(),
            paper_trade: PaperTradeSettings::from_env(),
            api_limits: ApiLimitsConfig::from_env(),
        }
    }
}
