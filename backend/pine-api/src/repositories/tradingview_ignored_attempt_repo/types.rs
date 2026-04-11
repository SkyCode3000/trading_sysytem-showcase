use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct TradingViewIgnoredAttemptUpsertRequest {
    pub user_id: Uuid,
    pub provider: String,
    pub external_id: String,
    pub remote_name: String,
    pub detail_url: String,
    pub script_type: Option<String>,
    pub author_username: Option<String>,
    pub status_code: Option<i32>,
    pub reason: String,
    pub last_session_id: Option<String>,
    pub last_cycle_index: Option<i64>,
    pub last_feed_script_type: Option<String>,
    pub last_sort: Option<String>,
    pub last_page: Option<i32>,
}

#[derive(Debug, Clone)]
pub struct TradingViewIgnoredAttemptSummary {
    pub user_id: Uuid,
    pub provider: String,
    pub external_id: String,
    pub remote_name: String,
    pub detail_url: String,
    pub script_type: Option<String>,
    pub author_username: Option<String>,
    pub status_code: Option<i32>,
    pub reason: String,
    pub last_session_id: Option<String>,
    pub last_cycle_index: Option<i64>,
    pub last_feed_script_type: Option<String>,
    pub last_sort: Option<String>,
    pub last_page: Option<i32>,
    pub occurrence_count: i64,
    pub first_seen_at: DateTime<Utc>,
    pub last_seen_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
