use chrono::{DateTime, Utc};
use sqlx::{postgres::PgPool, Row};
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
        sqlx::query(
            r#"
            INSERT INTO tradingview_ignored_attempts (
                user_id,
                provider,
                external_id,
                remote_name,
                detail_url,
                script_type,
                author_username,
                status_code,
                reason,
                last_session_id,
                last_cycle_index,
                last_feed_script_type,
                last_sort,
                last_page,
                occurrence_count,
                first_seen_at,
                last_seen_at,
                created_at,
                updated_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                $11, $12, $13, $14, 1, now(), now(), now(), now()
            )
            ON CONFLICT (user_id, provider, external_id) DO UPDATE SET
                remote_name = EXCLUDED.remote_name,
                detail_url = EXCLUDED.detail_url,
                script_type = EXCLUDED.script_type,
                author_username = EXCLUDED.author_username,
                status_code = EXCLUDED.status_code,
                reason = EXCLUDED.reason,
                last_session_id = EXCLUDED.last_session_id,
                last_cycle_index = EXCLUDED.last_cycle_index,
                last_feed_script_type = EXCLUDED.last_feed_script_type,
                last_sort = EXCLUDED.last_sort,
                last_page = EXCLUDED.last_page,
                occurrence_count = tradingview_ignored_attempts.occurrence_count + 1,
                last_seen_at = now(),
                updated_at = now()
            "#,
        )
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
        let rows = sqlx::query(
            r#"
            SELECT
                user_id,
                provider,
                external_id,
                remote_name,
                detail_url,
                script_type,
                author_username,
                status_code,
                reason,
                last_session_id,
                last_cycle_index,
                last_feed_script_type,
                last_sort,
                last_page,
                occurrence_count,
                first_seen_at,
                last_seen_at,
                created_at,
                updated_at
            FROM tradingview_ignored_attempts
            WHERE user_id = $1
              AND provider = $2
            ORDER BY last_seen_at DESC, remote_name ASC
            "#,
        )
        .bind(user_id)
        .bind(provider)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| TradingViewIgnoredAttemptSummary {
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
            })
            .collect())
    }

    pub async fn list_owned_by_provider_updated_since(
        &self,
        user_id: Uuid,
        provider: &str,
        updated_after: DateTime<Utc>,
    ) -> Result<Vec<TradingViewIgnoredAttemptSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                user_id,
                provider,
                external_id,
                remote_name,
                detail_url,
                script_type,
                author_username,
                status_code,
                reason,
                last_session_id,
                last_cycle_index,
                last_feed_script_type,
                last_sort,
                last_page,
                occurrence_count,
                first_seen_at,
                last_seen_at,
                created_at,
                updated_at
            FROM tradingview_ignored_attempts
            WHERE user_id = $1
              AND provider = $2
              AND updated_at > $3
            ORDER BY last_seen_at DESC, remote_name ASC
            "#,
        )
        .bind(user_id)
        .bind(provider)
        .bind(updated_after)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| TradingViewIgnoredAttemptSummary {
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
            })
            .collect())
    }

    pub async fn get_owned_by_external_id(
        &self,
        user_id: Uuid,
        provider: &str,
        external_id: &str,
    ) -> Result<Option<TradingViewIgnoredAttemptSummary>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                user_id,
                provider,
                external_id,
                remote_name,
                detail_url,
                script_type,
                author_username,
                status_code,
                reason,
                last_session_id,
                last_cycle_index,
                last_feed_script_type,
                last_sort,
                last_page,
                occurrence_count,
                first_seen_at,
                last_seen_at,
                created_at,
                updated_at
            FROM tradingview_ignored_attempts
            WHERE user_id = $1
              AND provider = $2
              AND external_id = $3
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(provider)
        .bind(external_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| TradingViewIgnoredAttemptSummary {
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
        }))
    }
}
