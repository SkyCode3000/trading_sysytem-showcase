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

/// Full application configuration
#[derive(Debug, Clone)]
pub struct AppConfig {
    /// Server settings
    pub server: ServerConfig,
    /// Data provider settings
    pub data: DataConfig,
    /// Compiler settings
    pub compiler: CompilerConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server: ServerConfig::default(),
            data: DataConfig::default(),
            compiler: CompilerConfig::default(),
        }
    }
}

impl AppConfig {
    /// Load full configuration from environment
    pub fn from_env() -> Self {
        Self {
            server: ServerConfig::from_env(),
            data: DataConfig::from_env(),
            compiler: CompilerConfig::from_env(),
        }
    }
}
