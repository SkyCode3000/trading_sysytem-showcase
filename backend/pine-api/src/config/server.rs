use super::*;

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
