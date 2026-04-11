use super::*;

#[derive(Debug, Deserialize)]
pub struct NotificationsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationChannelsRequest {
    pub in_app_enabled: Option<bool>,
    pub telegram_enabled: Option<bool>,
    pub telegram_chat_id: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationGroupsRequest {
    pub script_compile_enabled: Option<bool>,
    pub optimizer_enabled: Option<bool>,
    pub bot_status_enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationEventsRequest {
    pub script_compile_queued_enabled: Option<bool>,
    pub script_compile_started_enabled: Option<bool>,
    pub script_compile_completed_enabled: Option<bool>,
    pub script_compile_failed_enabled: Option<bool>,
    pub optimizer_queued_enabled: Option<bool>,
    pub optimizer_started_enabled: Option<bool>,
    pub optimizer_canceling_enabled: Option<bool>,
    pub optimizer_completed_enabled: Option<bool>,
    pub optimizer_failed_enabled: Option<bool>,
    pub optimizer_canceled_enabled: Option<bool>,
    pub bot_running_enabled: Option<bool>,
    pub bot_stopped_enabled: Option<bool>,
    pub bot_error_enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct UpdateNotificationSettingsRequest {
    pub channels: Option<UpdateNotificationChannelsRequest>,
    pub groups: Option<UpdateNotificationGroupsRequest>,
    pub events: Option<UpdateNotificationEventsRequest>,
}
