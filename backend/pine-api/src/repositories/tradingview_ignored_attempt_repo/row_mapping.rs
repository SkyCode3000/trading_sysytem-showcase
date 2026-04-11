use sqlx::{postgres::PgRow, Row};

use super::types::TradingViewIgnoredAttemptSummary;

pub(super) fn ignored_attempt_summary_from_row(row: PgRow) -> TradingViewIgnoredAttemptSummary {
    TradingViewIgnoredAttemptSummary {
        user_id: row.get("user_id"),
        provider: row.get("provider"),
        external_id: row.get("external_id"),
        remote_name: row.get("remote_name"),
        detail_url: row.get("detail_url"),
        script_type: row.get("script_type"),
        author_username: row.get("author_username"),
        status_code: row.get("status_code"),
        reason: row.get("reason"),
        last_session_id: row.get("last_session_id"),
        last_cycle_index: row.get("last_cycle_index"),
        last_feed_script_type: row.get("last_feed_script_type"),
        last_sort: row.get("last_sort"),
        last_page: row.get("last_page"),
        occurrence_count: row.get("occurrence_count"),
        first_seen_at: row.get("first_seen_at"),
        last_seen_at: row.get("last_seen_at"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    }
}
