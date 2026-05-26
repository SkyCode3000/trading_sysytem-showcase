use super::*;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpeechTranscriptionConfig {
    pub enabled: bool,
    pub provider: SpeechTranscriptionProvider,
    pub max_duration_seconds: u64,
    pub max_bytes: u64,
    pub timeout_seconds: u64,
    pub max_concurrent: usize,
    pub temp_dir: PathBuf,
    pub sidecar_url: String,
    pub model: String,
    pub language: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SpeechTranscriptionProvider {
    Disabled,
    Mock,
    LocalFasterWhisper,
    WhisperCpp,
    ExternalApi,
}

impl Default for SpeechTranscriptionConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            provider: SpeechTranscriptionProvider::LocalFasterWhisper,
            max_duration_seconds: 60,
            max_bytes: 10 * 1024 * 1024,
            timeout_seconds: 180,
            max_concurrent: 2,
            temp_dir: PathBuf::from(".tmp/speech_transcription"),
            sidecar_url: "http://127.0.0.1:5555".to_string(),
            model: "small".to_string(),
            language: None,
        }
    }
}

impl SpeechTranscriptionConfig {
    pub fn from_env() -> Self {
        Self::from_env_with(|name| env::var(name).ok())
    }

    fn from_env_with(get: impl Fn(&str) -> Option<String>) -> Self {
        let mut config = Self::default();
        if let Some(value) = first_env(
            &get,
            &["SPEECH_TRANSCRIPTION_ENABLED", "TELEGRAM_VOICE_ENABLED"],
        ) {
            config.enabled = parse_bool(&value).unwrap_or(config.enabled);
        }
        if let Some(value) = first_env(
            &get,
            &["SPEECH_TRANSCRIPTION_PROVIDER", "TELEGRAM_VOICE_PROVIDER"],
        ) {
            config.provider = SpeechTranscriptionProvider::parse(&value).unwrap_or(config.provider);
        }
        if let Some(value) = first_env(
            &get,
            &[
                "SPEECH_TRANSCRIPTION_MAX_DURATION_SECONDS",
                "TELEGRAM_VOICE_MAX_DURATION_SECONDS",
            ],
        ) {
            config.max_duration_seconds = parse_u64(&value, config.max_duration_seconds);
        }
        if let Some(value) = first_env(
            &get,
            &["SPEECH_TRANSCRIPTION_MAX_BYTES", "TELEGRAM_VOICE_MAX_BYTES"],
        ) {
            config.max_bytes = parse_u64(&value, config.max_bytes);
        }
        if let Some(value) = first_env(
            &get,
            &[
                "SPEECH_TRANSCRIPTION_TIMEOUT_SECONDS",
                "TELEGRAM_VOICE_TRANSCRIBE_TIMEOUT_SECONDS",
            ],
        ) {
            config.timeout_seconds = parse_u64(&value, config.timeout_seconds);
        }
        if let Some(value) = first_env(
            &get,
            &[
                "SPEECH_TRANSCRIPTION_MAX_CONCURRENT",
                "TELEGRAM_VOICE_MAX_CONCURRENT",
            ],
        ) {
            config.max_concurrent = parse_usize(&value, config.max_concurrent);
        }
        if let Some(value) = first_env(
            &get,
            &["SPEECH_TRANSCRIPTION_TEMP_DIR", "TELEGRAM_VOICE_TEMP_DIR"],
        ) {
            if !value.trim().is_empty() {
                config.temp_dir = PathBuf::from(value);
            }
        }
        if let Some(value) = first_env(
            &get,
            &["SPEECH_TRANSCRIPTION_SIDECAR_URL", "WHISPER_SERVER_URL"],
        ) {
            if !value.trim().is_empty() {
                config.sidecar_url = value;
            }
        }
        if let Some(value) = first_env(&get, &["SPEECH_TRANSCRIPTION_MODEL", "WHISPER_MODEL"]) {
            if let Some(model) = normalize_model_name(&value) {
                config.model = model;
            }
        }
        if let Some(value) = first_env(
            &get,
            &["SPEECH_TRANSCRIPTION_LANGUAGE", "TELEGRAM_VOICE_LANGUAGE"],
        ) {
            let value = value.trim();
            if !value.is_empty() && !value.eq_ignore_ascii_case("auto") {
                config.language = Some(value.to_string());
            }
        }
        config
    }
}

impl SpeechTranscriptionProvider {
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

fn first_env(get: &impl Fn(&str) -> Option<String>, names: &[&str]) -> Option<String> {
    names
        .iter()
        .find_map(|name| get(name).filter(|value| !value.trim().is_empty()))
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

fn parse_usize(value: &str, fallback: usize) -> usize {
    value
        .trim()
        .parse::<usize>()
        .ok()
        .filter(|value| *value > 0)
        .unwrap_or(fallback)
}

fn normalize_model_name(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    let normalized = match trimmed.to_ascii_lowercase().as_str() {
        "whisper-large-v3" | "faster-whisper-large-v3" | "large_v3" | "largev3" => "large-v3",
        "whisper-large-v3-turbo"
        | "faster-whisper-large-v3-turbo"
        | "large_v3_turbo"
        | "largev3turbo" => "large-v3-turbo",
        _ => trimmed,
    };
    Some(normalized.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn speech_config_defaults_to_disabled_local_provider() {
        let config = SpeechTranscriptionConfig::default();

        assert!(!config.enabled);
        assert_eq!(
            config.provider,
            SpeechTranscriptionProvider::LocalFasterWhisper
        );
        assert_eq!(config.max_duration_seconds, 60);
        assert_eq!(config.max_bytes, 10 * 1024 * 1024);
        assert_eq!(config.max_concurrent, 2);
        assert_eq!(config.sidecar_url, "http://127.0.0.1:5555");
    }

    #[test]
    fn speech_config_reads_common_env_values() {
        let config = SpeechTranscriptionConfig::from_env_with(|name| match name {
            "SPEECH_TRANSCRIPTION_ENABLED" => Some("true".to_string()),
            "SPEECH_TRANSCRIPTION_PROVIDER" => Some("mock".to_string()),
            "SPEECH_TRANSCRIPTION_MAX_DURATION_SECONDS" => Some("45".to_string()),
            "SPEECH_TRANSCRIPTION_MAX_BYTES" => Some("1234".to_string()),
            "SPEECH_TRANSCRIPTION_TIMEOUT_SECONDS" => Some("30".to_string()),
            "SPEECH_TRANSCRIPTION_MAX_CONCURRENT" => Some("3".to_string()),
            "SPEECH_TRANSCRIPTION_TEMP_DIR" => Some("tmp/speech".to_string()),
            "SPEECH_TRANSCRIPTION_SIDECAR_URL" => Some("http://127.0.0.1:7777".to_string()),
            "SPEECH_TRANSCRIPTION_MODEL" => Some("base".to_string()),
            "SPEECH_TRANSCRIPTION_LANGUAGE" => Some("ru".to_string()),
            _ => None,
        });

        assert!(config.enabled);
        assert_eq!(config.provider, SpeechTranscriptionProvider::Mock);
        assert_eq!(config.max_duration_seconds, 45);
        assert_eq!(config.max_bytes, 1234);
        assert_eq!(config.timeout_seconds, 30);
        assert_eq!(config.max_concurrent, 3);
        assert_eq!(config.temp_dir, PathBuf::from("tmp/speech"));
        assert_eq!(config.sidecar_url, "http://127.0.0.1:7777");
        assert_eq!(config.model, "base");
        assert_eq!(config.language.as_deref(), Some("ru"));
    }

    #[test]
    fn speech_config_keeps_telegram_voice_env_as_fallback() {
        let config = SpeechTranscriptionConfig::from_env_with(|name| match name {
            "TELEGRAM_VOICE_ENABLED" => Some("true".to_string()),
            "TELEGRAM_VOICE_PROVIDER" => Some("mock".to_string()),
            "WHISPER_SERVER_URL" => Some("http://127.0.0.1:7777".to_string()),
            "WHISPER_MODEL" => Some("base".to_string()),
            "TELEGRAM_VOICE_LANGUAGE" => Some("ru".to_string()),
            _ => None,
        });

        assert!(config.enabled);
        assert_eq!(config.provider, SpeechTranscriptionProvider::Mock);
        assert_eq!(config.sidecar_url, "http://127.0.0.1:7777");
        assert_eq!(config.model, "base");
        assert_eq!(config.language.as_deref(), Some("ru"));
    }

    #[test]
    fn speech_config_normalizes_common_large_v3_aliases() {
        let config = SpeechTranscriptionConfig::from_env_with(|name| match name {
            "SPEECH_TRANSCRIPTION_MODEL" => Some("whisper-large-v3".to_string()),
            _ => None,
        });

        assert_eq!(config.model, "large-v3");
    }

    #[test]
    fn speech_config_allows_auto_language_detection() {
        let config = SpeechTranscriptionConfig::from_env_with(|name| match name {
            "SPEECH_TRANSCRIPTION_LANGUAGE" => Some("auto".to_string()),
            _ => None,
        });

        assert_eq!(config.language, None);
    }
}
