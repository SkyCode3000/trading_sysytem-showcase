use axum::extract::{Multipart, State};
use axum::http::StatusCode;
use axum::Json;
use pine_ir::{ErrorCode, ErrorMetadata};
use serde::Serialize;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, HandlerError};
use crate::services::query::optional_trimmed_owned;
use crate::services::speech_transcription::{
    transcribe_audio, SpeechAudioSource, SpeechTranscriptionError, SpeechTranscriptionInput,
    SpeechTranscriptionResult,
};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct SpeechTranscriptionResponse {
    pub transcript: SpeechTranscriptionResult,
}

#[derive(Debug)]
struct SpeechMultipartPayload {
    file_name: String,
    bytes: Vec<u8>,
    duration_seconds: Option<u64>,
    mime_type: Option<String>,
    language: Option<String>,
    source: SpeechAudioSource,
}

pub async fn transcribe_speech(
    _auth: AuthUser,
    State(state): State<AppState>,
    multipart: Multipart,
) -> Result<Json<SpeechTranscriptionResponse>, HandlerError> {
    let payload = parse_speech_multipart(multipart).await?;
    let input = SpeechTranscriptionInput {
        file_name: payload.file_name,
        bytes: payload.bytes,
        duration_seconds: payload.duration_seconds,
        mime_type: payload.mime_type,
        language: payload.language,
        source: payload.source,
    };

    let _permit = state
        .speech_transcription_semaphore()
        .try_acquire_owned()
        .map_err(|_| {
            error_response(map_speech_error(SpeechTranscriptionError::Busy {
                max_concurrent: state.speech_config().max_concurrent,
            }))
        })?;

    let transcript = transcribe_audio(state.speech_config(), input)
        .await
        .map_err(|error| error_response(map_speech_error(error)))?;

    Ok(Json(SpeechTranscriptionResponse { transcript }))
}

async fn parse_speech_multipart(
    mut multipart: Multipart,
) -> Result<SpeechMultipartPayload, HandlerError> {
    let mut file_name = None;
    let mut file_bytes = None;
    let mut mime_type = None;
    let mut duration_seconds = None;
    let mut language = None;
    let mut source = SpeechAudioSource::WebMicrophone;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|error| invalid_request(format!("Invalid multipart payload: {error}")))?
    {
        let name = field.name().unwrap_or_default().to_string();
        let part_file_name = field.file_name().map(str::to_string);
        let part_mime_type = field.content_type().map(str::to_string);
        let bytes = field
            .bytes()
            .await
            .map_err(|error| invalid_request(format!("Invalid multipart field: {error}")))?;

        match name.as_str() {
            "audio" | "file" => {
                file_name = Some(
                    part_file_name
                        .and_then(|value| optional_trimmed_owned(Some(&value)))
                        .unwrap_or_else(|| "speech-audio".to_string()),
                );
                mime_type = part_mime_type;
                file_bytes = Some(bytes.to_vec());
            }
            "duration_seconds" => {
                duration_seconds = parse_optional_u64_field(&bytes, "duration_seconds")?;
            }
            "language" => {
                language = parse_optional_text_field(&bytes)?;
            }
            "source" => {
                source = parse_speech_source(parse_optional_text_field(&bytes)?.as_deref())?;
            }
            _ => {}
        }
    }

    let bytes = file_bytes.ok_or_else(|| invalid_request("Speech audio file is required"))?;
    if bytes.is_empty() {
        return Err(invalid_request("Speech audio file cannot be empty"));
    }

    Ok(SpeechMultipartPayload {
        file_name: file_name.unwrap_or_else(|| "speech-audio".to_string()),
        bytes,
        duration_seconds,
        mime_type,
        language,
        source,
    })
}

fn parse_optional_text_field(bytes: &[u8]) -> Result<Option<String>, HandlerError> {
    let value = std::str::from_utf8(bytes)
        .map_err(|_| invalid_request("Multipart text field must be valid UTF-8"))?
        .trim()
        .to_string();
    Ok((!value.is_empty()).then_some(value))
}

fn parse_optional_u64_field(bytes: &[u8], field_name: &str) -> Result<Option<u64>, HandlerError> {
    let Some(value) = parse_optional_text_field(bytes)? else {
        return Ok(None);
    };
    value
        .parse::<u64>()
        .map(Some)
        .map_err(|_| invalid_request(format!("{field_name} must be a positive integer")))
}

fn parse_speech_source(value: Option<&str>) -> Result<SpeechAudioSource, HandlerError> {
    match value
        .unwrap_or("web_microphone")
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "" | "web" | "web_microphone" | "microphone" => Ok(SpeechAudioSource::WebMicrophone),
        "telegram" | "telegram_voice" => Ok(SpeechAudioSource::TelegramVoice),
        "upload" | "uploaded_audio" => Ok(SpeechAudioSource::UploadedAudio),
        "internal" => Ok(SpeechAudioSource::Internal),
        other => Err(invalid_request(format!(
            "Unsupported speech audio source: {other}"
        ))),
    }
}

fn map_speech_error(error: SpeechTranscriptionError) -> ApiError {
    match error {
        SpeechTranscriptionError::Disabled
        | SpeechTranscriptionError::TooLarge { .. }
        | SpeechTranscriptionError::TooLong { .. }
        | SpeechTranscriptionError::Busy { .. }
        | SpeechTranscriptionError::UnsupportedProvider { .. } => {
            ApiError::invalid_request(error.to_string())
        }
        SpeechTranscriptionError::ProviderRequest(_)
        | SpeechTranscriptionError::InvalidResponse(_) => ApiError::new(
            StatusCode::BAD_GATEWAY,
            ErrorCode::ApiDataProvider,
            error.to_string(),
            ErrorMetadata::default(),
        ),
    }
}

fn invalid_request(message: impl Into<String>) -> HandlerError {
    error_response(ApiError::invalid_request(message))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_default_source_as_web_microphone() {
        assert_eq!(
            parse_speech_source(None).unwrap(),
            SpeechAudioSource::WebMicrophone
        );
    }

    #[test]
    fn parses_supported_source_aliases() {
        assert_eq!(
            parse_speech_source(Some("telegram")).unwrap(),
            SpeechAudioSource::TelegramVoice
        );
        assert_eq!(
            parse_speech_source(Some("uploaded_audio")).unwrap(),
            SpeechAudioSource::UploadedAudio
        );
        assert_eq!(
            parse_speech_source(Some("internal")).unwrap(),
            SpeechAudioSource::Internal
        );
    }

    #[test]
    fn rejects_unknown_source() {
        let err = parse_speech_source(Some("dictation")).unwrap_err();
        assert_eq!(err.0, StatusCode::BAD_REQUEST);
        assert!(err.1 .0.message.contains("Unsupported speech audio source"));
    }

    #[test]
    fn parses_optional_duration() {
        assert_eq!(
            parse_optional_u64_field(b"42", "duration_seconds").unwrap(),
            Some(42)
        );
        assert_eq!(
            parse_optional_u64_field(b"   ", "duration_seconds").unwrap(),
            None
        );
    }
}
