use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct NotificationRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub category: String,
    pub severity: String,
    pub title: String,
    pub message: String,
    pub source_kind: Option<String>,
    pub source_id: Option<String>,
    pub payload: Value,
    pub read_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

pub struct NotificationRepository {
    pool: PgPool,
}

pub struct CreateNotificationParams<'a> {
    pub user_id: Uuid,
    pub category: &'a str,
    pub severity: &'a str,
    pub title: &'a str,
    pub message: &'a str,
    pub source_kind: Option<&'a str>,
    pub source_id: Option<&'a str>,
    pub dedupe_key: Option<&'a str>,
    pub payload: &'a Value,
}

impl NotificationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create(
        &self,
        params: CreateNotificationParams<'_>,
    ) -> Result<Option<NotificationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO notifications (
                id,
                user_id,
                category,
                severity,
                title,
                message,
                source_kind,
                source_id,
                dedupe_key,
                payload
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT DO NOTHING
            RETURNING id, user_id, category, severity, title, message, source_kind, source_id, payload, read_at, created_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.category)
        .bind(params.severity)
        .bind(params.title)
        .bind(params.message)
        .bind(params.source_kind)
        .bind(params.source_id)
        .bind(params.dedupe_key)
        .bind(params.payload)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_notification).transpose()?)
    }

    pub async fn list_for_user(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<NotificationRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, user_id, category, severity, title, message, source_kind, source_id, payload, read_at, created_at
            FROM notifications
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(user_id)
        .bind(limit.max(1))
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_notification).collect()
    }

    pub async fn count_unread(&self, user_id: Uuid) -> Result<i64, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT COUNT(*) AS unread_count
            FROM notifications
            WHERE user_id = $1 AND read_at IS NULL
            "#,
        )
        .bind(user_id)
        .fetch_one(&self.pool)
        .await?;

        Ok(row.get::<i64, _>("unread_count"))
    }

    pub async fn mark_read(&self, user_id: Uuid, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE notifications
            SET read_at = COALESCE(read_at, $3)
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(id)
        .bind(Utc::now())
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    pub async fn mark_all_read(&self, user_id: Uuid) -> Result<u64, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE notifications
            SET read_at = COALESCE(read_at, $2)
            WHERE user_id = $1 AND read_at IS NULL
            "#,
        )
        .bind(user_id)
        .bind(Utc::now())
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected())
    }
}

fn row_to_notification(row: sqlx::postgres::PgRow) -> Result<NotificationRecord, sqlx::Error> {
    Ok(NotificationRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        category: row.get("category"),
        severity: row.get("severity"),
        title: row.get("title"),
        message: row.get("message"),
        source_kind: row.get("source_kind"),
        source_id: row.get("source_id"),
        payload: row.get("payload"),
        read_at: row.get("read_at"),
        created_at: row.get("created_at"),
    })
}
