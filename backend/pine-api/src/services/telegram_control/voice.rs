use axum::http::StatusCode;

use pine_ir::{ErrorCode, ErrorMetadata};

use crate::error::ApiError;
use crate::services::speech_transcription::SpeechTranscriptionError;

pub(super) fn telegram_file_name(file_path: &str) -> String {
    file_path
        .rsplit('/')
        .next()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("telegram-voice.ogg")
        .to_string()
}

pub(super) fn telegram_voice_mime_type(file_path: &str) -> Option<String> {
    match file_path
        .rsplit('.')
        .next()
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("ogg") | Some("oga") => Some("audio/ogg".to_string()),
        Some("mp3") => Some("audio/mpeg".to_string()),
        Some("m4a") => Some("audio/mp4".to_string()),
        Some("wav") => Some("audio/wav".to_string()),
        _ => None,
    }
}

pub(super) fn map_telegram_download_error(error: crate::delivery::TelegramSendError) -> ApiError {
    if error.provider_status.is_none()
        && error
            .message
            .to_ascii_lowercase()
            .contains("bot token is not configured")
    {
        return ApiError::invalid_request(error.message);
    }

    ApiError::new(
        StatusCode::BAD_GATEWAY,
        ErrorCode::ApiDataProvider,
        format!("Telegram voice download failed: {}", error.message),
        ErrorMetadata::default(),
    )
}

pub(super) fn map_speech_error(error: SpeechTranscriptionError) -> ApiError {
    match error {
        SpeechTranscriptionError::Disabled
        | SpeechTranscriptionError::TooLarge { .. }
        | SpeechTranscriptionError::TooLong { .. }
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
