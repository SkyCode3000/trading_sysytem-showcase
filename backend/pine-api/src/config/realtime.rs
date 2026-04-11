use super::*;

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
