use super::*;

#[derive(Debug, Serialize)]
pub struct NotificationsResponse {
    pub notifications: Vec<UserNotification>,
    pub unread_count: i64,
}

#[derive(Debug, Serialize)]
pub struct NotificationMutationResponse {
    pub unread_count: i64,
}

#[derive(Debug, Serialize)]
pub struct TelegramTestResponse {
    pub delivered: bool,
}
