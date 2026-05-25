use std::time::Duration;

use reqwest::multipart;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::config::{TelegramVoiceConfig, TelegramVoiceProvider};

#[derive(Debug, Clone)]
pub struct VoiceTranscriptionInput {
    pub file_name: String,
    pub bytes: Vec<u8>,
    pub duration_seconds: Option<u64>,
    pub mime_type: Option<String>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VoiceTranscriptionResult {
    pub text: String,
    pub language: Option<String>,
    pub duration_seconds: Option<f64>,
    pub provider: String,
    pub model: Option<String>,
}

#[derive(Debug, Error)]
pub enum VoiceTranscriptionError {
    #[error("Telegram voice transcription is disabled")]
    Disabled,
    #[error("Telegram voice file is too large: {actual_bytes} bytes > {max_bytes} bytes")]
    TooLarge { actual_bytes: u64, max_bytes: u64 },
    #[error("Telegram voice message is too long: {actual_seconds}s > {max_seconds}s")]
    TooLong {
        actual_seconds: u64,
        max_seconds: u64,
    },
    #[error("Telegram voice provider is not implemented: {provider}")]
    UnsupportedProvider { provider: &'static str },
    #[error("Telegram voice provider request failed: {0}")]
    ProviderRequest(String),
    #[error("Telegram voice provider returned invalid transcript: {0}")]
    InvalidResponse(String),
}

#[derive(Debug, Deserialize)]
struct WhisperSidecarResponse {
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

pub async fn transcribe_voice(
    config: &TelegramVoiceConfig,
    input: VoiceTranscriptionInput,
) -> Result<VoiceTranscriptionResult, VoiceTranscriptionError> {
    validate_input(config, &input)?;

    match config.provider {
        TelegramVoiceProvider::Disabled => Err(VoiceTranscriptionError::Disabled),
        TelegramVoiceProvider::Mock => Ok(mock_transcription(input)),
        TelegramVoiceProvider::LocalFasterWhisper => {
            transcribe_with_whisper_sidecar(config, input).await
        }
        TelegramVoiceProvider::WhisperCpp | TelegramVoiceProvider::ExternalApi => {
            Err(VoiceTranscriptionError::UnsupportedProvider {
                provider: config.provider.as_str(),
            })
        }
    }
}

fn validate_input(
    config: &TelegramVoiceConfig,
    input: &VoiceTranscriptionInput,
) -> Result<(), VoiceTranscriptionError> {
    if !config.enabled || matches!(config.provider, TelegramVoiceProvider::Disabled) {
        return Err(VoiceTranscriptionError::Disabled);
    }

    let actual_bytes = input.bytes.len() as u64;
    if actual_bytes > config.max_bytes {
        return Err(VoiceTranscriptionError::TooLarge {
            actual_bytes,
            max_bytes: config.max_bytes,
        });
    }

    if let Some(actual_seconds) = input.duration_seconds {
        if actual_seconds > config.max_duration_seconds {
            return Err(VoiceTranscriptionError::TooLong {
                actual_seconds,
                max_seconds: config.max_duration_seconds,
            });
        }
    }

    Ok(())
}

async fn transcribe_with_whisper_sidecar(
    config: &TelegramVoiceConfig,
    input: VoiceTranscriptionInput,
) -> Result<VoiceTranscriptionResult, VoiceTranscriptionError> {
    let url = format!(
        "{}/transcribe",
        config.whisper_server_url.trim_end_matches('/')
    );
    let mut part = multipart::Part::bytes(input.bytes).file_name(input.file_name);
    if let Some(mime_type) = input.mime_type.as_deref() {
        part = part
            .mime_str(mime_type)
            .map_err(|error| VoiceTranscriptionError::InvalidResponse(error.to_string()))?;
    }

    let mut form = multipart::Form::new()
        .part("file", part)
        .text("model", config.whisper_model.clone());
    if let Some(language) = input.language.filter(|value| !value.trim().is_empty()) {
        form = form.text("language", language);
    }

    let response = reqwest::Client::new()
        .post(url)
        .timeout(Duration::from_secs(config.timeout_seconds))
        .multipart(form)
        .send()
        .await
        .map_err(|error| VoiceTranscriptionError::ProviderRequest(error.to_string()))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(VoiceTranscriptionError::ProviderRequest(format!(
            "sidecar {status}: {body}"
        )));
    }

    let body = response
        .json::<WhisperSidecarResponse>()
        .await
        .map_err(|error| VoiceTranscriptionError::InvalidResponse(error.to_string()))?;
    normalize_sidecar_response(body, config)
}

fn normalize_sidecar_response(
    body: WhisperSidecarResponse,
    config: &TelegramVoiceConfig,
) -> Result<VoiceTranscriptionResult, VoiceTranscriptionError> {
    let text = body.text.trim().to_string();
    if text.is_empty() {
        return Err(VoiceTranscriptionError::InvalidResponse(
            "empty transcript".to_string(),
        ));
    }

    Ok(VoiceTranscriptionResult {
        text,
        language: body.language,
        duration_seconds: body.duration,
        provider: body
            .provider
            .unwrap_or_else(|| config.provider.as_str().to_string()),
        model: body.model.or_else(|| Some(config.whisper_model.clone())),
    })
}

fn mock_transcription(input: VoiceTranscriptionInput) -> VoiceTranscriptionResult {
    VoiceTranscriptionResult {
        text: "mock telegram voice transcript".to_string(),
        language: input.language,
        duration_seconds: input.duration_seconds.map(|value| value as f64),
        provider: TelegramVoiceProvider::Mock.as_str().to_string(),
        model: Some("mock".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enabled_mock_config() -> TelegramVoiceConfig {
        TelegramVoiceConfig {
            enabled: true,
            provider: TelegramVoiceProvider::Mock,
            max_duration_seconds: 60,
            max_bytes: 8,
            timeout_seconds: 5,
            temp_dir: ".tmp/telegram_voice".into(),
            whisper_server_url: "http://127.0.0.1:5555".to_string(),
            whisper_model: "small".to_string(),
        }
    }

    fn input(bytes: Vec<u8>, duration_seconds: Option<u64>) -> VoiceTranscriptionInput {
        VoiceTranscriptionInput {
            file_name: "voice.ogg".to_string(),
            bytes,
            duration_seconds,
            mime_type: Some("audio/ogg".to_string()),
            language: Some("ru".to_string()),
        }
    }

    #[tokio::test]
    async fn disabled_config_rejects_transcription() {
        let mut config = enabled_mock_config();
        config.enabled = false;

        let err = transcribe_voice(&config, input(vec![1, 2], Some(1)))
            .await
            .unwrap_err();

        assert!(matches!(err, VoiceTranscriptionError::Disabled));
    }

    #[tokio::test]
    async fn validates_size_before_provider_call() {
        let err = transcribe_voice(&enabled_mock_config(), input(vec![1; 9], Some(1)))
            .await
            .unwrap_err();

        assert!(matches!(
            err,
            VoiceTranscriptionError::TooLarge {
                actual_bytes: 9,
                max_bytes: 8
            }
        ));
    }

    #[tokio::test]
    async fn validates_duration_before_provider_call() {
        let err = transcribe_voice(&enabled_mock_config(), input(vec![1, 2], Some(61)))
            .await
            .unwrap_err();

        assert!(matches!(
            err,
            VoiceTranscriptionError::TooLong {
                actual_seconds: 61,
                max_seconds: 60
            }
        ));
    }

    #[tokio::test]
    async fn mock_provider_returns_transcript() {
        let result = transcribe_voice(&enabled_mock_config(), input(vec![1, 2], Some(3)))
            .await
            .unwrap();

        assert_eq!(result.text, "mock telegram voice transcript");
        assert_eq!(result.language.as_deref(), Some("ru"));
        assert_eq!(result.provider, "mock");
        assert_eq!(result.duration_seconds, Some(3.0));
    }
}
