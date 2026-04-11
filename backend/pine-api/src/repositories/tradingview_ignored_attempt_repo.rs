mod queries;
mod row_mapping;
mod types;

use chrono::{DateTime, Utc};
use sqlx::postgres::PgPool;
use uuid::Uuid;

use queries::{
    GET_IGNORED_ATTEMPT_SQL, LIST_IGNORED_ATTEMPTS_SQL, LIST_UPDATED_IGNORED_ATTEMPTS_SQL,
    UPSERT_IGNORED_ATTEMPT_SQL,
};
use row_mapping::ignored_attempt_summary_from_row;

pub use types::{TradingViewIgnoredAttemptSummary, TradingViewIgnoredAttemptUpsertRequest};

pub struct TradingViewIgnoredAttemptRepository {
    pool: PgPool,
}

impl TradingViewIgnoredAttemptRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn upsert(
        &self,
        req: TradingViewIgnoredAttemptUpsertRequest,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(UPSERT_IGNORED_ATTEMPT_SQL)
            .bind(req.user_id)
            .bind(req.provider)
            .bind(req.external_id)
            .bind(req.remote_name)
            .bind(req.detail_url)
            .bind(req.script_type)
            .bind(req.author_username)
            .bind(req.status_code)
            .bind(req.reason)
            .bind(req.last_session_id)
            .bind(req.last_cycle_index)
            .bind(req.last_feed_script_type)
            .bind(req.last_sort)
            .bind(req.last_page)
            .execute(&self.pool)
            .await?;

        Ok(())
    }

    pub async fn list_owned_by_provider(
        &self,
        user_id: Uuid,
        provider: &str,
    ) -> Result<Vec<TradingViewIgnoredAttemptSummary>, sqlx::Error> {
        let rows = sqlx::query(LIST_IGNORED_ATTEMPTS_SQL)
            .bind(user_id)
            .bind(provider)
            .fetch_all(&self.pool)
            .await?;

        Ok(rows
            .into_iter()
            .map(ignored_attempt_summary_from_row)
            .collect())
    }

    pub async fn list_owned_by_provider_updated_since(
        &self,
        user_id: Uuid,
        provider: &str,
        updated_after: DateTime<Utc>,
    ) -> Result<Vec<TradingViewIgnoredAttemptSummary>, sqlx::Error> {
        let rows = sqlx::query(LIST_UPDATED_IGNORED_ATTEMPTS_SQL)
            .bind(user_id)
            .bind(provider)
            .bind(updated_after)
            .fetch_all(&self.pool)
            .await?;

        Ok(rows
            .into_iter()
            .map(ignored_attempt_summary_from_row)
            .collect())
    }

    pub async fn get_owned_by_external_id(
        &self,
        user_id: Uuid,
        provider: &str,
        external_id: &str,
    ) -> Result<Option<TradingViewIgnoredAttemptSummary>, sqlx::Error> {
        let row = sqlx::query(GET_IGNORED_ATTEMPT_SQL)
            .bind(user_id)
            .bind(provider)
            .bind(external_id)
            .fetch_optional(&self.pool)
            .await?;

        Ok(row.map(ignored_attempt_summary_from_row))
    }
}
