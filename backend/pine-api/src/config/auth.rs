use super::*;

#[derive(Debug, Clone)]
pub struct AuthConfig {
    /// JWT secret (HMAC)
    pub jwt_secret: String,
    /// Access token TTL in minutes
    pub access_ttl_minutes: i64,
    /// Refresh token TTL in days
    pub refresh_ttl_days: i64,
    /// One-time bootstrap token for creating the first workspace owner.
    pub bootstrap_admin_token: Option<String>,
    /// Optional email allow-list for the one-time workspace owner bootstrap flow.
    pub bootstrap_admin_email: Option<String>,
}

impl Default for AuthConfig {
    fn default() -> Self {
        Self {
            jwt_secret: "dev-secret-change-me".to_string(),
            access_ttl_minutes: 15,
            refresh_ttl_days: 30,
            bootstrap_admin_token: None,
            bootstrap_admin_email: None,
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
        if let Ok(value) = env::var("PINE_BOOTSTRAP_ADMIN_TOKEN") {
            let value = value.trim();
            if !value.is_empty() {
                config.bootstrap_admin_token = Some(value.to_string());
            }
        }
        if let Ok(value) = env::var("PINE_BOOTSTRAP_ADMIN_EMAIL") {
            let value = value.trim().to_lowercase();
            if !value.is_empty() {
                config.bootstrap_admin_email = Some(value);
            }
        }
        config
    }
}
