use super::*;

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
