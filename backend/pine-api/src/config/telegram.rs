use super::*;

#[derive(Debug, Clone)]
pub struct TelegramConfig {
    pub bot_token: Option<String>,
    pub api_base_url: String,
    pub control_webhook_secret: Option<String>,
}

impl Default for TelegramConfig {
    fn default() -> Self {
        Self {
            bot_token: None,
            api_base_url: "https://api.telegram.org".to_string(),
            control_webhook_secret: None,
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
        config
    }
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
}
