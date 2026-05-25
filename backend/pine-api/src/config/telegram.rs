use super::*;

#[derive(Debug, Clone)]
pub struct TelegramConfig {
    pub bot_token: Option<String>,
    pub api_base_url: String,
    pub voice: TelegramVoiceConfig,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TelegramVoiceConfig {
    pub enabled: bool,
    pub provider: TelegramVoiceProvider,
    pub max_duration_seconds: u64,
    pub max_bytes: u64,
    pub timeout_seconds: u64,
    pub temp_dir: PathBuf,
    pub whisper_server_url: String,
    pub whisper_model: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TelegramVoiceProvider {
    Disabled,
    Mock,
    LocalFasterWhisper,
    WhisperCpp,
    ExternalApi,
}

impl Default for TelegramConfig {
    fn default() -> Self {
        Self {
            bot_token: None,
            api_base_url: "https://api.telegram.org".to_string(),
            voice: TelegramVoiceConfig::default(),
        }
    }
}

impl Default for TelegramVoiceConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            provider: TelegramVoiceProvider::LocalFasterWhisper,
            max_duration_seconds: 60,
            max_bytes: 10 * 1024 * 1024,
            timeout_seconds: 90,
            temp_dir: PathBuf::from(".tmp/telegram_voice"),
            whisper_server_url: "http://127.0.0.1:5555".to_string(),
            whisper_model: "small".to_string(),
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
        config.voice = TelegramVoiceConfig::from_env_with(get);
        config
    }
}

impl TelegramVoiceConfig {
    fn from_env_with(get: impl Fn(&str) -> Option<String>) -> Self {
        let mut config = Self::default();
        if let Some(value) = get("TELEGRAM_VOICE_ENABLED") {
            config.enabled = parse_bool(&value).unwrap_or(config.enabled);
        }
        if let Some(value) = get("TELEGRAM_VOICE_PROVIDER") {
            config.provider = TelegramVoiceProvider::parse(&value).unwrap_or(config.provider);
        }
        if let Some(value) = get("TELEGRAM_VOICE_MAX_DURATION_SECONDS") {
            config.max_duration_seconds = parse_u64(&value, config.max_duration_seconds);
        }
        if let Some(value) = get("TELEGRAM_VOICE_MAX_BYTES") {
            config.max_bytes = parse_u64(&value, config.max_bytes);
        }
        if let Some(value) = get("TELEGRAM_VOICE_TRANSCRIBE_TIMEOUT_SECONDS") {
            config.timeout_seconds = parse_u64(&value, config.timeout_seconds);
        }
        if let Some(value) = get("TELEGRAM_VOICE_TEMP_DIR") {
            if !value.trim().is_empty() {
                config.temp_dir = PathBuf::from(value);
            }
        }
        if let Some(value) = get("WHISPER_SERVER_URL") {
            if !value.trim().is_empty() {
                config.whisper_server_url = value;
            }
        }
        if let Some(value) = get("WHISPER_MODEL") {
            if !value.trim().is_empty() {
                config.whisper_model = value;
            }
        }
        config
    }
}

impl TelegramVoiceProvider {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Disabled => "disabled",
            Self::Mock => "mock",
            Self::LocalFasterWhisper => "local_faster_whisper",
            Self::WhisperCpp => "whisper_cpp",
            Self::ExternalApi => "external_api",
        }
    }

    fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "disabled" | "off" | "none" => Some(Self::Disabled),
            "mock" | "test" => Some(Self::Mock),
            "local" | "faster_whisper" | "local_faster_whisper" => Some(Self::LocalFasterWhisper),
            "whisper_cpp" | "whisper.cpp" => Some(Self::WhisperCpp),
            "external" | "external_api" => Some(Self::ExternalApi),
            _ => None,
        }
    }
}

fn parse_bool(value: &str) -> Option<bool> {
    match value.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" => Some(true),
        "0" | "false" | "no" | "off" => Some(false),
        _ => None,
    }
}

fn parse_u64(value: &str, fallback: u64) -> u64 {
    value
        .trim()
        .parse::<u64>()
        .ok()
        .filter(|value| *value > 0)
        .unwrap_or(fallback)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn voice_config_defaults_to_disabled_local_provider() {
        let config = TelegramVoiceConfig::default();

        assert!(!config.enabled);
        assert_eq!(config.provider, TelegramVoiceProvider::LocalFasterWhisper);
        assert_eq!(config.max_duration_seconds, 60);
        assert_eq!(config.max_bytes, 10 * 1024 * 1024);
        assert_eq!(config.whisper_server_url, "http://127.0.0.1:5555");
    }

    #[test]
    fn voice_config_reads_expected_env_values() {
        let config = TelegramVoiceConfig::from_env_with(|name| match name {
            "TELEGRAM_VOICE_ENABLED" => Some("true".to_string()),
            "TELEGRAM_VOICE_PROVIDER" => Some("mock".to_string()),
            "TELEGRAM_VOICE_MAX_DURATION_SECONDS" => Some("45".to_string()),
            "TELEGRAM_VOICE_MAX_BYTES" => Some("1234".to_string()),
            "TELEGRAM_VOICE_TRANSCRIBE_TIMEOUT_SECONDS" => Some("30".to_string()),
            "TELEGRAM_VOICE_TEMP_DIR" => Some("tmp/voice".to_string()),
            "WHISPER_SERVER_URL" => Some("http://127.0.0.1:7777".to_string()),
            "WHISPER_MODEL" => Some("base".to_string()),
            _ => None,
        });

        assert!(config.enabled);
        assert_eq!(config.provider, TelegramVoiceProvider::Mock);
        assert_eq!(config.max_duration_seconds, 45);
        assert_eq!(config.max_bytes, 1234);
        assert_eq!(config.timeout_seconds, 30);
        assert_eq!(config.temp_dir, PathBuf::from("tmp/voice"));
        assert_eq!(config.whisper_server_url, "http://127.0.0.1:7777");
        assert_eq!(config.whisper_model, "base");
    }
}
