use std::process::Command;
use std::time::Duration;

use reqwest::multipart;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use thiserror::Error;

use crate::config::{SpeechTranscriptionConfig, SpeechTranscriptionProvider};
use crate::services::query::optional_trimmed_owned;

#[derive(Debug, Clone)]
pub struct SpeechTranscriptionInput {
    pub file_name: String,
    pub bytes: Vec<u8>,
    pub duration_seconds: Option<u64>,
    pub mime_type: Option<String>,
    pub language: Option<String>,
    pub source: SpeechAudioSource,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SpeechAudioSource {
    TelegramVoice,
    WebMicrophone,
    UploadedAudio,
    Internal,
}

impl SpeechAudioSource {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::TelegramVoice => "telegram_voice",
            Self::WebMicrophone => "web_microphone",
            Self::UploadedAudio => "uploaded_audio",
            Self::Internal => "internal",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SpeechTranscriptionResult {
    pub text: String,
    pub language: Option<String>,
    pub duration_seconds: Option<f64>,
    pub provider: String,
    pub model: Option<String>,
    pub source: SpeechAudioSource,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct SpeechTranscriptionHealth {
    pub enabled: bool,
    pub provider: String,
    pub model: String,
    pub language: Option<String>,
    pub sidecar_url: Option<String>,
    pub max_duration_seconds: u64,
    pub max_bytes: u64,
    pub timeout_seconds: u64,
    pub max_concurrent: usize,
    pub temp_dir: String,
    pub temp_dir_ready: bool,
    pub ffmpeg_available: Option<bool>,
    pub default_model_loaded: Option<bool>,
    pub default_model_cached: Option<bool>,
    pub preload_model: Option<bool>,
    pub ready: bool,
    pub message: String,
}

#[derive(Debug, Error)]
pub enum SpeechTranscriptionError {
    #[error("Speech transcription is disabled")]
    Disabled,
    #[error("Speech audio file is too large: {actual_bytes} bytes > {max_bytes} bytes")]
    TooLarge { actual_bytes: u64, max_bytes: u64 },
    #[error("Speech audio is too long: {actual_seconds}s > {max_seconds}s")]
    TooLong {
        actual_seconds: u64,
        max_seconds: u64,
    },
    #[error("Speech transcription provider is not implemented: {provider}")]
    UnsupportedProvider { provider: &'static str },
    #[error(
        "Speech transcription is busy: {max_concurrent} concurrent request(s) are already running"
    )]
    Busy { max_concurrent: usize },
    #[error("Speech transcription provider request failed: {0}")]
    ProviderRequest(String),
    #[error("Speech transcription provider returned invalid transcript: {0}")]
    InvalidResponse(String),
}

#[derive(Debug, Deserialize)]
struct SpeechSidecarResponse {
    text: String,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    provider: Option<String>,
    #[serde(default)]
    model: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SpeechSidecarHealthResponse {
    #[serde(default)]
    ready: bool,
    #[serde(default)]
    ffmpeg_available: Option<bool>,
    #[serde(default)]
    faster_whisper_available: Option<bool>,
    #[serde(default)]
    default_model_loaded: Option<bool>,
    #[serde(default)]
    default_model_cached: Option<bool>,
    #[serde(default)]
    preload_model: Option<bool>,
}

pub async fn transcribe_audio(
    config: &SpeechTranscriptionConfig,
    input: SpeechTranscriptionInput,
) -> Result<SpeechTranscriptionResult, SpeechTranscriptionError> {
    validate_input(config, &input)?;

    match config.provider {
        SpeechTranscriptionProvider::Disabled => Err(SpeechTranscriptionError::Disabled),
        SpeechTranscriptionProvider::Mock => Ok(mock_transcription(input)),
        SpeechTranscriptionProvider::LocalFasterWhisper => {
            transcribe_with_sidecar(config, input).await
        }
        SpeechTranscriptionProvider::WhisperCpp | SpeechTranscriptionProvider::ExternalApi => {
            Err(SpeechTranscriptionError::UnsupportedProvider {
                provider: config.provider.as_str(),
            })
        }
    }
}

pub async fn check_transcription_health(
    config: &SpeechTranscriptionConfig,
) -> SpeechTranscriptionHealth {
    if !config.enabled || matches!(config.provider, SpeechTranscriptionProvider::Disabled) {
        return SpeechTranscriptionHealth {
            enabled: false,
            provider: config.provider.as_str().to_string(),
            model: config.model.clone(),
            language: config.language.clone(),
            sidecar_url: None,
            max_duration_seconds: config.max_duration_seconds,
            max_bytes: config.max_bytes,
            timeout_seconds: config.timeout_seconds,
            max_concurrent: config.max_concurrent,
            temp_dir: config.temp_dir.to_string_lossy().to_string(),
            temp_dir_ready: temp_dir_ready(config),
            ffmpeg_available: None,
            default_model_loaded: None,
            default_model_cached: None,
            preload_model: None,
            ready: false,
            message: "speech transcription is disabled".to_string(),
        };
    }

    match config.provider {
        SpeechTranscriptionProvider::Mock => SpeechTranscriptionHealth {
            enabled: true,
            provider: config.provider.as_str().to_string(),
            model: config.model.clone(),
            language: config.language.clone(),
            sidecar_url: None,
            max_duration_seconds: config.max_duration_seconds,
            max_bytes: config.max_bytes,
            timeout_seconds: config.timeout_seconds,
            max_concurrent: config.max_concurrent,
            temp_dir: config.temp_dir.to_string_lossy().to_string(),
            temp_dir_ready: temp_dir_ready(config),
            ffmpeg_available: None,
            default_model_loaded: Some(true),
            default_model_cached: Some(true),
            preload_model: None,
            ready: true,
            message: "mock speech transcription is ready".to_string(),
        },
        SpeechTranscriptionProvider::LocalFasterWhisper => check_sidecar_health(config).await,
        SpeechTranscriptionProvider::WhisperCpp | SpeechTranscriptionProvider::ExternalApi => {
            SpeechTranscriptionHealth {
                enabled: true,
                provider: config.provider.as_str().to_string(),
                model: config.model.clone(),
                language: config.language.clone(),
                sidecar_url: None,
                max_duration_seconds: config.max_duration_seconds,
                max_bytes: config.max_bytes,
                timeout_seconds: config.timeout_seconds,
                max_concurrent: config.max_concurrent,
                temp_dir: config.temp_dir.to_string_lossy().to_string(),
                temp_dir_ready: temp_dir_ready(config),
                ffmpeg_available: Some(ffmpeg_available()),
                default_model_loaded: None,
                default_model_cached: None,
                preload_model: None,
                ready: false,
                message: "speech transcription provider is not implemented".to_string(),
            }
        }
        SpeechTranscriptionProvider::Disabled => unreachable!("disabled handled above"),
    }
}

pub fn transcript_text_preview(text: &str, max_chars: usize) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .replace("bot_token", "bot_[redacted]")
        .replace("Authorization", "[redacted]")
        .replace("authorization", "[redacted]")
        .chars()
        .take(max_chars)
        .collect()
}

pub fn transcription_audit_preview(result: &SpeechTranscriptionResult) -> Value {
    json!({
        "text_preview": transcript_text_preview(&result.text, 240),
        "language": result.language,
        "duration_seconds": result.duration_seconds,
        "provider": result.provider,
        "model": result.model,
        "source": result.source.as_str(),
    })
}

fn validate_input(
    config: &SpeechTranscriptionConfig,
    input: &SpeechTranscriptionInput,
) -> Result<(), SpeechTranscriptionError> {
    if !config.enabled || matches!(config.provider, SpeechTranscriptionProvider::Disabled) {
        return Err(SpeechTranscriptionError::Disabled);
    }

    let actual_bytes = input.bytes.len() as u64;
    if actual_bytes > config.max_bytes {
        return Err(SpeechTranscriptionError::TooLarge {
            actual_bytes,
            max_bytes: config.max_bytes,
        });
    }

    if let Some(actual_seconds) = input.duration_seconds {
        if actual_seconds > config.max_duration_seconds {
            return Err(SpeechTranscriptionError::TooLong {
                actual_seconds,
                max_seconds: config.max_duration_seconds,
            });
        }
    }

    Ok(())
}

async fn transcribe_with_sidecar(
    config: &SpeechTranscriptionConfig,
    input: SpeechTranscriptionInput,
) -> Result<SpeechTranscriptionResult, SpeechTranscriptionError> {
    let source = input.source.clone();
    let url = format!("{}/transcribe", config.sidecar_url.trim_end_matches('/'));
    let mut part = multipart::Part::bytes(input.bytes).file_name(input.file_name);
    if let Some(mime_type) = input.mime_type.as_deref() {
        part = part
            .mime_str(mime_type)
            .map_err(|error| SpeechTranscriptionError::InvalidResponse(error.to_string()))?;
    }

    let mut form = multipart::Form::new()
        .part("file", part)
        .text("model", config.model.clone())
        .text("source", source.as_str().to_string());
    if let Some(language) = input
        .language
        .or_else(|| config.language.clone())
        .and_then(|value| optional_trimmed_owned(Some(&value)))
    {
        form = form.text("language", language);
    }

    let response = reqwest::Client::new()
        .post(url)
        .timeout(Duration::from_secs(config.timeout_seconds))
        .multipart(form)
        .send()
        .await
        .map_err(|error| SpeechTranscriptionError::ProviderRequest(error.to_string()))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(SpeechTranscriptionError::ProviderRequest(format!(
            "sidecar {status}: {body}"
        )));
    }

    let body = response
        .json::<SpeechSidecarResponse>()
        .await
        .map_err(|error| SpeechTranscriptionError::InvalidResponse(error.to_string()))?;
    normalize_sidecar_response(body, config, source)
}

async fn check_sidecar_health(config: &SpeechTranscriptionConfig) -> SpeechTranscriptionHealth {
    let url = format!("{}/health", config.sidecar_url.trim_end_matches('/'));
    let result = reqwest::Client::new()
        .get(&url)
        .timeout(Duration::from_secs(config.timeout_seconds.min(10)))
        .send()
        .await;

    match result {
        Ok(response) if response.status().is_success() => {
            let sidecar_health = response.json::<SpeechSidecarHealthResponse>().await.ok();
            let sidecar_ready = sidecar_health
                .as_ref()
                .map(|health| health.ready)
                .unwrap_or(true);
            let sidecar_ffmpeg = sidecar_health
                .as_ref()
                .and_then(|health| health.ffmpeg_available)
                .or_else(|| Some(ffmpeg_available()));
            let faster_whisper_ready = sidecar_health
                .as_ref()
                .and_then(|health| health.faster_whisper_available)
                .unwrap_or(sidecar_ready);
            SpeechTranscriptionHealth {
                enabled: true,
                provider: config.provider.as_str().to_string(),
                model: config.model.clone(),
                language: config.language.clone(),
                sidecar_url: Some(config.sidecar_url.clone()),
                max_duration_seconds: config.max_duration_seconds,
                max_bytes: config.max_bytes,
                timeout_seconds: config.timeout_seconds,
                max_concurrent: config.max_concurrent,
                temp_dir: config.temp_dir.to_string_lossy().to_string(),
                temp_dir_ready: temp_dir_ready(config),
                ffmpeg_available: sidecar_ffmpeg,
                default_model_loaded: sidecar_health
                    .as_ref()
                    .and_then(|health| health.default_model_loaded),
                default_model_cached: sidecar_health
                    .as_ref()
                    .and_then(|health| health.default_model_cached),
                preload_model: sidecar_health
                    .as_ref()
                    .and_then(|health| health.preload_model),
                ready: sidecar_ready && faster_whisper_ready,
                message: if sidecar_ready && faster_whisper_ready {
                    "local faster-whisper sidecar is ready".to_string()
                } else {
                    "local faster-whisper sidecar is not ready".to_string()
                },
            }
        }
        Ok(response) => SpeechTranscriptionHealth {
            enabled: true,
            provider: config.provider.as_str().to_string(),
            model: config.model.clone(),
            language: config.language.clone(),
            sidecar_url: Some(config.sidecar_url.clone()),
            max_duration_seconds: config.max_duration_seconds,
            max_bytes: config.max_bytes,
            timeout_seconds: config.timeout_seconds,
            max_concurrent: config.max_concurrent,
            temp_dir: config.temp_dir.to_string_lossy().to_string(),
            temp_dir_ready: temp_dir_ready(config),
            ffmpeg_available: Some(ffmpeg_available()),
            default_model_loaded: None,
            default_model_cached: None,
            preload_model: None,
            ready: false,
            message: format!("sidecar health check returned {}", response.status()),
        },
        Err(error) => SpeechTranscriptionHealth {
            enabled: true,
            provider: config.provider.as_str().to_string(),
            model: config.model.clone(),
            language: config.language.clone(),
            sidecar_url: Some(config.sidecar_url.clone()),
            max_duration_seconds: config.max_duration_seconds,
            max_bytes: config.max_bytes,
            timeout_seconds: config.timeout_seconds,
            max_concurrent: config.max_concurrent,
            temp_dir: config.temp_dir.to_string_lossy().to_string(),
            temp_dir_ready: temp_dir_ready(config),
            ffmpeg_available: Some(ffmpeg_available()),
            default_model_loaded: None,
            default_model_cached: None,
            preload_model: None,
            ready: false,
            message: format!("sidecar health check failed: {error}"),
        },
    }
}

fn temp_dir_ready(config: &SpeechTranscriptionConfig) -> bool {
    std::fs::create_dir_all(&config.temp_dir).is_ok()
}

fn ffmpeg_available() -> bool {
    Command::new("ffmpeg")
        .arg("-version")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

fn normalize_sidecar_response(
    body: SpeechSidecarResponse,
    config: &SpeechTranscriptionConfig,
    source: SpeechAudioSource,
) -> Result<SpeechTranscriptionResult, SpeechTranscriptionError> {
    let text = optional_trimmed_owned(Some(&body.text))
        .ok_or_else(|| SpeechTranscriptionError::InvalidResponse("empty transcript".to_string()))?;

    Ok(SpeechTranscriptionResult {
        text,
        language: body.language,
        duration_seconds: body.duration,
        provider: body
            .provider
            .unwrap_or_else(|| config.provider.as_str().to_string()),
        model: body.model.or_else(|| Some(config.model.clone())),
        source,
    })
}

fn mock_transcription(input: SpeechTranscriptionInput) -> SpeechTranscriptionResult {
    SpeechTranscriptionResult {
        text: "mock speech transcript".to_string(),
        language: input.language,
        duration_seconds: input.duration_seconds.map(|value| value as f64),
        provider: SpeechTranscriptionProvider::Mock.as_str().to_string(),
        model: Some("mock".to_string()),
        source: input.source,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enabled_mock_config() -> SpeechTranscriptionConfig {
        SpeechTranscriptionConfig {
            enabled: true,
            provider: SpeechTranscriptionProvider::Mock,
            max_duration_seconds: 60,
            max_bytes: 8,
            timeout_seconds: 5,
            max_concurrent: 2,
            temp_dir: ".tmp/speech_transcription".into(),
            sidecar_url: "http://127.0.0.1:5555".to_string(),
            model: "small".to_string(),
            language: Some("ru".to_string()),
        }
    }

    fn input(
        bytes: Vec<u8>,
        duration_seconds: Option<u64>,
        source: SpeechAudioSource,
    ) -> SpeechTranscriptionInput {
        SpeechTranscriptionInput {
            file_name: "voice.ogg".to_string(),
            bytes,
            duration_seconds,
            mime_type: Some("audio/ogg".to_string()),
            language: Some("ru".to_string()),
            source,
        }
    }

    #[tokio::test]
    async fn disabled_config_rejects_transcription() {
        let mut config = enabled_mock_config();
        config.enabled = false;

        let err = transcribe_audio(
            &config,
            input(vec![1, 2], Some(1), SpeechAudioSource::TelegramVoice),
        )
        .await
        .unwrap_err();

        assert!(matches!(err, SpeechTranscriptionError::Disabled));
    }

    #[tokio::test]
    async fn validates_size_before_provider_call() {
        let err = transcribe_audio(
            &enabled_mock_config(),
            input(vec![1; 9], Some(1), SpeechAudioSource::WebMicrophone),
        )
        .await
        .unwrap_err();

        assert!(matches!(
            err,
            SpeechTranscriptionError::TooLarge {
                actual_bytes: 9,
                max_bytes: 8
            }
        ));
    }

    #[tokio::test]
    async fn validates_duration_before_provider_call() {
        let err = transcribe_audio(
            &enabled_mock_config(),
            input(vec![1, 2], Some(61), SpeechAudioSource::TelegramVoice),
        )
        .await
        .unwrap_err();

        assert!(matches!(
            err,
            SpeechTranscriptionError::TooLong {
                actual_seconds: 61,
                max_seconds: 60
            }
        ));
    }

    #[tokio::test]
    async fn mock_provider_returns_transcript_for_web_microphone() {
        let result = transcribe_audio(
            &enabled_mock_config(),
            input(vec![1, 2], Some(3), SpeechAudioSource::WebMicrophone),
        )
        .await
        .unwrap();

        assert_eq!(result.text, "mock speech transcript");
        assert_eq!(result.language.as_deref(), Some("ru"));
        assert_eq!(result.provider, "mock");
        assert_eq!(result.duration_seconds, Some(3.0));
        assert_eq!(result.source, SpeechAudioSource::WebMicrophone);
    }

    #[tokio::test]
    async fn health_check_reports_mock_ready_without_sidecar() {
        let health = check_transcription_health(&enabled_mock_config()).await;

        assert!(health.enabled);
        assert!(health.ready);
        assert_eq!(health.provider, "mock");
        assert_eq!(health.sidecar_url, None);
    }

    #[test]
    fn transcription_audit_preview_is_bounded_and_redacted() {
        let result = SpeechTranscriptionResult {
            text: "  run   bot_token Authorization secret now  ".to_string(),
            language: Some("en".to_string()),
            duration_seconds: Some(2.5),
            provider: "mock".to_string(),
            model: Some("mock".to_string()),
            source: SpeechAudioSource::WebMicrophone,
        };

        let preview = transcription_audit_preview(&result);

        assert_eq!(
            preview.get("text_preview").and_then(Value::as_str),
            Some("run bot_[redacted] [redacted] secret now")
        );
        assert_eq!(
            preview.get("source").and_then(Value::as_str),
            Some("web_microphone")
        );
    }
}
