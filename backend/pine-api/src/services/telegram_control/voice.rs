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

pub(super) fn speech_error_reply_text(error: &SpeechTranscriptionError) -> String {
    match error {
        SpeechTranscriptionError::Disabled => {
            "Voice transcription is not configured yet. Please send a text command for now."
                .to_string()
        }
        SpeechTranscriptionError::TooLarge { .. } => {
            "Voice message is too large to transcribe. Please send a shorter voice message or a text command."
                .to_string()
        }
        SpeechTranscriptionError::TooLong { .. } => {
            "Voice message is too long to transcribe. Please send a shorter voice message or a text command."
                .to_string()
        }
        SpeechTranscriptionError::Busy { .. } => {
            "Voice transcription is busy. Please retry in a moment or send the command as text."
                .to_string()
        }
        SpeechTranscriptionError::UnsupportedProvider { .. }
        | SpeechTranscriptionError::ProviderRequest(_)
        | SpeechTranscriptionError::InvalidResponse(_) => {
            "Voice transcription failed. Please try again or send the command as text."
                .to_string()
        }
    }
}
