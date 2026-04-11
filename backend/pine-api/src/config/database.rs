use super::*;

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
