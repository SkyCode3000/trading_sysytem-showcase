use super::*;

#[derive(Debug, Clone)]
pub struct TelegramConfig {
    pub bot_token: Option<String>,
    pub api_base_url: String,
    pub control_webhook_secret: Option<String>,
    pub control_polling_enabled: bool,
    pub control_polling_interval_ms: u64,
    pub control_polling_timeout_seconds: u64,
    pub control_polling_limit: u64,
}

impl Default for TelegramConfig {
    fn default() -> Self {
        Self {
            bot_token: None,
            api_base_url: "https://api.telegram.org".to_string(),
            control_webhook_secret: None,
            control_polling_enabled: local_control_polling_default(),
            control_polling_interval_ms: 1000,
            control_polling_timeout_seconds: 2,
            control_polling_limit: 50,
        }
    }
}

impl TelegramConfig {
    pub fn from_env() -> Self {
        Self::from_env_with(|name| env::var(name).ok())
    }

    fn from_env_with(get: impl Fn(&str) -> Option<String>) -> Self {
        let mut config = Self::default();
        if let Some(value) = get("PINE_TELEGRAM_BOT_TOKEN") {
            if !value.trim().is_empty() {
                config.bot_token = Some(value);
            }
        }
        if let Some(value) = get("PINE_TELEGRAM_API_BASE_URL") {
            if !value.trim().is_empty() {
                config.api_base_url = value;
            }
        }
        if let Some(value) = get("PINE_TELEGRAM_CONTROL_WEBHOOK_SECRET")
            .or_else(|| get("TELEGRAM_CONTROL_WEBHOOK_SECRET"))
        {
            if !value.trim().is_empty() {
                config.control_webhook_secret = Some(value);
            }
        }
        if let Some(value) = get("PINE_TELEGRAM_CONTROL_POLLING_ENABLED")
            .or_else(|| get("TELEGRAM_CONTROL_POLLING_ENABLED"))
        {
            config.control_polling_enabled = bool_env(&value);
        }
        if let Some(value) = get("PINE_TELEGRAM_CONTROL_POLLING_INTERVAL_MS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.control_polling_interval_ms = parsed.clamp(250, 60_000);
            }
        }
        if let Some(value) = get("PINE_TELEGRAM_CONTROL_POLLING_TIMEOUT_SECONDS") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.control_polling_timeout_seconds = parsed.min(30);
            }
        }
        if let Some(value) = get("PINE_TELEGRAM_CONTROL_POLLING_LIMIT") {
            if let Ok(parsed) = value.parse::<u64>() {
                config.control_polling_limit = parsed.clamp(1, 100);
            }
        }
        config
    }
}

fn bool_env(value: &str) -> bool {
    matches!(
        value.trim().to_ascii_lowercase().as_str(),
        "1" | "true" | "yes" | "on"
    )
}

fn local_control_polling_default() -> bool {
    cfg!(debug_assertions)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn telegram_config_reads_control_webhook_secret() {
        let env = HashMap::from([(
            "PINE_TELEGRAM_CONTROL_WEBHOOK_SECRET",
            "secret-token".to_string(),
        )]);
        let config = TelegramConfig::from_env_with(|name| env.get(name).cloned());

        assert_eq!(
            config.control_webhook_secret.as_deref(),
            Some("secret-token")
        );
    }

    #[test]
    fn telegram_config_keeps_legacy_control_webhook_secret_alias() {
        let env = HashMap::from([(
            "TELEGRAM_CONTROL_WEBHOOK_SECRET",
            "legacy-secret".to_string(),
        )]);
        let config = TelegramConfig::from_env_with(|name| env.get(name).cloned());

        assert_eq!(
            config.control_webhook_secret.as_deref(),
            Some("legacy-secret")
        );
    }

    #[test]
    fn telegram_control_polling_defaults_to_local_debug_behavior() {
        let config = TelegramConfig::from_env_with(|_| None);

        assert_eq!(config.control_polling_enabled, cfg!(debug_assertions));
    }

    #[test]
    fn telegram_control_polling_env_overrides_local_default() {
        let env = HashMap::from([("PINE_TELEGRAM_CONTROL_POLLING_ENABLED", "false".to_string())]);
        let disabled = TelegramConfig::from_env_with(|name| env.get(name).cloned());

        assert!(!disabled.control_polling_enabled);

        let env = HashMap::from([("PINE_TELEGRAM_CONTROL_POLLING_ENABLED", "true".to_string())]);
        let enabled = TelegramConfig::from_env_with(|name| env.get(name).cloned());

        assert!(enabled.control_polling_enabled);
    }
}
