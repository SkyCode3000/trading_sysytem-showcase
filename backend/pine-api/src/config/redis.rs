use super::*;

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
