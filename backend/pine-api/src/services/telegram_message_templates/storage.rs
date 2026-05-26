use sqlx::error::ErrorKind;

use crate::error::ApiError;
use crate::repositories::telegram_message_template_repo::TelegramMessageTemplateRepository;
use crate::state::AppState;

pub(super) fn repo(state: &AppState) -> TelegramMessageTemplateRepository {
    TelegramMessageTemplateRepository::new(state.db().pool().clone())
}

pub(super) fn map_write_error(error: sqlx::Error) -> ApiError {
    if let sqlx::Error::Database(db_error) = &error {
        if db_error.kind() == ErrorKind::UniqueViolation {
            return ApiError::conflict("Telegram message template already exists.");
        }
        if db_error.kind() == ErrorKind::CheckViolation {
            return ApiError::invalid_request(db_error.message().to_string());
        }
    }
    ApiError::internal(error.to_string())
}
