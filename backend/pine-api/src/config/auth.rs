use super::*;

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
