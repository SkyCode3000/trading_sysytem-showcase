use super::*;

#[derive(Debug, Clone)]
pub struct TelegramConfig {
    pub bot_token: Option<String>,
    pub api_base_url: String,
}

impl Default for TelegramConfig {
    fn default() -> Self {
        Self {
            bot_token: None,
            api_base_url: "https://api.telegram.org".to_string(),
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
        config
    }
}
