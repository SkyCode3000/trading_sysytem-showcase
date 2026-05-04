use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, error_response_with_code, ErrorResponse};
use crate::notification_types::{NotificationSettingsResponse, UserNotification};
use crate::repositories::notification_repo::NotificationRepository;
pub use crate::services::notifications::{TelegramTestResponse, UpdateNotificationSettingsRequest};
use crate::state::AppState;
use pine_ir::{ErrorCode, ErrorMetadata};

mod helpers;
mod list;
mod mutations;
mod requests;
mod responses;
mod settings;
mod telegram;

pub use list::list_notifications;
pub use mutations::{mark_all_notifications_read, mark_notification_read};
pub use requests::NotificationsQuery;
pub use settings::{get_notification_settings, update_notification_settings};
pub use telegram::send_test_telegram_notification;
