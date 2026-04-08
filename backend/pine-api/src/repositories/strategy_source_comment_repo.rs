use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct StrategySourceCommentUpsertRequest {
    pub strategy_id: Uuid,
    pub provider: String,
    pub comment_id: i64,
    pub parent_comment_id: Option<i64>,
    pub root_comment_id: i64,
    pub depth: i32,
    pub body_text: String,
    pub body_ast: Value,
    pub source_created_at: DateTime<Utc>,
    pub editable_until: Option<DateTime<Utc>>,
    pub likes_count: Option<i64>,
    pub user_vote: Option<i32>,
    pub author_external_id: Option<i64>,
    pub author_username: Option<String>,
    pub author_avatar_url: Option<String>,
    pub author_badges: Value,
    pub is_hidden: bool,
    pub spam_status: Value,
    pub platform: Option<String>,
    pub platform_link_url: Option<String>,
    pub platform_link_text: Option<String>,
    pub sort_index: i32,
    pub raw_payload: Value,
}

#[derive(Debug, Clone)]
pub struct StrategySourceCommentSummary {
    pub strategy_id: Uuid,
    pub provider: String,
    pub comment_id: i64,
    pub parent_comment_id: Option<i64>,
    pub root_comment_id: i64,
    pub depth: i32,
    pub body_text: String,
    pub source_created_at: DateTime<Utc>,
    pub editable_until: Option<DateTime<Utc>>,
    pub likes_count: Option<i64>,
    pub user_vote: Option<i32>,
    pub author_external_id: Option<i64>,
    pub author_username: Option<String>,
    pub author_avatar_url: Option<String>,
    pub is_hidden: bool,
    pub platform: Option<String>,
    pub platform_link_url: Option<String>,
    pub platform_link_text: Option<String>,
    pub sort_index: i32,
}

pub struct StrategySourceCommentRepository {
    pool: PgPool,
}

impl StrategySourceCommentRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn replace_for_strategy(
        &self,
        strategy_id: Uuid,
        provider: &str,
        comments: &[StrategySourceCommentUpsertRequest],
    ) -> Result<(), sqlx::Error> {
        let mut tx = self.pool.begin().await?;

        sqlx::query(
            r#"
            DELETE FROM strategy_source_comments
            WHERE strategy_id = $1
              AND provider = $2
            "#,
        )
        .bind(strategy_id)
        .bind(provider)
        .execute(&mut *tx)
        .await?;

        for comment in comments {
            sqlx::query(
                r#"
                INSERT INTO strategy_source_comments (
                    strategy_id,
                    provider,
                    comment_id,
                    parent_comment_id,
                    root_comment_id,
                    depth,
                    body_text,
                    body_ast,
                    source_created_at,
                    editable_until,
                    likes_count,
                    user_vote,
                    author_external_id,
                    author_username,
                    author_avatar_url,
                    author_badges,
                    is_hidden,
                    spam_status,
                    platform,
                    platform_link_url,
                    platform_link_text,
                    sort_index,
                    raw_payload,
                    created_at,
                    updated_at
                )
                VALUES (
                    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                    $11, $12, $13, $14, $15, $16, $17, $18,
                    $19, $20, $21, $22, $23, now(), now()
                )
                "#,
            )
            .bind(comment.strategy_id)
            .bind(&comment.provider)
            .bind(comment.comment_id)
            .bind(comment.parent_comment_id)
            .bind(comment.root_comment_id)
            .bind(comment.depth)
            .bind(&comment.body_text)
            .bind(&comment.body_ast)
            .bind(comment.source_created_at)
            .bind(comment.editable_until)
            .bind(comment.likes_count)
            .bind(comment.user_vote)
            .bind(comment.author_external_id)
            .bind(&comment.author_username)
            .bind(&comment.author_avatar_url)
            .bind(&comment.author_badges)
            .bind(comment.is_hidden)
            .bind(&comment.spam_status)
            .bind(&comment.platform)
            .bind(&comment.platform_link_url)
            .bind(&comment.platform_link_text)
            .bind(comment.sort_index)
            .bind(&comment.raw_payload)
            .execute(&mut *tx)
            .await?;
        }

        tx.commit().await?;
        Ok(())
    }

    pub async fn list_owned_by_strategy(
        &self,
        owner_id: Uuid,
        strategy_id: Uuid,
        provider: &str,
    ) -> Result<Vec<StrategySourceCommentSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                c.strategy_id,
                c.provider,
                c.comment_id,
                c.parent_comment_id,
                c.root_comment_id,
                c.depth,
                c.body_text,
                c.source_created_at,
                c.editable_until,
                c.likes_count,
                c.user_vote,
                c.author_external_id,
                c.author_username,
                c.author_avatar_url,
                c.is_hidden,
                c.platform,
                c.platform_link_url,
                c.platform_link_text,
                c.sort_index
            FROM strategy_source_comments c
            JOIN strategies s ON s.id = c.strategy_id
            WHERE s.owner_id = $1
              AND c.strategy_id = $2
              AND c.provider = $3
            ORDER BY c.sort_index ASC, c.source_created_at ASC, c.comment_id ASC
            "#,
        )
        .bind(owner_id)
        .bind(strategy_id)
        .bind(provider)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }
}

fn row_to_summary(row: sqlx::postgres::PgRow) -> StrategySourceCommentSummary {
    StrategySourceCommentSummary {
        strategy_id: row.get("strategy_id"),
        provider: row.get("provider"),
        comment_id: row.get("comment_id"),
        parent_comment_id: row.get("parent_comment_id"),
        root_comment_id: row.get("root_comment_id"),
        depth: row.get("depth"),
        body_text: row.get("body_text"),
        source_created_at: row.get("source_created_at"),
        editable_until: row.get("editable_until"),
        likes_count: row.get("likes_count"),
        user_vote: row.get("user_vote"),
        author_external_id: row.get("author_external_id"),
        author_username: row.get("author_username"),
        author_avatar_url: row.get("author_avatar_url"),
        is_hidden: row.get("is_hidden"),
        platform: row.get("platform"),
        platform_link_url: row.get("platform_link_url"),
        platform_link_text: row.get("platform_link_text"),
        sort_index: row.get("sort_index"),
    }
}
