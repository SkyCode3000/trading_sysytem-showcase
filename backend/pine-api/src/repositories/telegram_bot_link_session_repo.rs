use chrono::{DateTime, Utc};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

pub const TELEGRAM_BOT_LINK_TTL_MINUTES: i64 = 60 * 24 * 365 * 10;

#[derive(Debug, Clone)]
pub struct TelegramBotLinkSessionRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub code: String,
    pub status: String,
    pub chat_id: Option<String>,
    pub update_id: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub consumed_at: Option<DateTime<Utc>>,
}

pub struct TelegramBotLinkSessionRepository {
    pool: PgPool,
}

impl TelegramBotLinkSessionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_pending(
        &self,
        user_id: Uuid,
        code: &str,
        ttl_minutes: i64,
    ) -> Result<TelegramBotLinkSessionRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO telegram_bot_link_sessions (
                id, user_id, code, status, expires_at
            )
            VALUES ($1, $2, $3, 'pending', now() + make_interval(mins => $4::int))
            RETURNING id, user_id, code, status, chat_id, update_id, created_at, expires_at, consumed_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(user_id)
        .bind(code)
        .bind(ttl_minutes as i32)
        .fetch_one(&self.pool)
        .await?;

        row_to_session(row)
    }

    pub async fn create_account_code(
        &self,
        user_id: Uuid,
    ) -> Result<TelegramBotLinkSessionRecord, sqlx::Error> {
        self.create_pending(
            user_id,
            &new_telegram_bot_link_code(),
            TELEGRAM_BOT_LINK_TTL_MINUTES,
        )
        .await
    }

    pub async fn latest_pending_for_user(
        &self,
        user_id: Uuid,
    ) -> Result<Option<TelegramBotLinkSessionRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, user_id, code, status, chat_id, update_id, created_at, expires_at, consumed_at
            FROM telegram_bot_link_sessions
            WHERE user_id = $1
              AND status = 'pending'
              AND expires_at > now()
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_session).transpose()
    }

    pub async fn latest_pending_for_code(
        &self,
        code: &str,
        normalized_code: &str,
    ) -> Result<Option<TelegramBotLinkSessionRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, user_id, code, status, chat_id, update_id, created_at, expires_at, consumed_at
            FROM telegram_bot_link_sessions
            WHERE status = 'pending'
              AND expires_at > now()
              AND (
                UPPER(code) = UPPER($1)
                OR REPLACE(UPPER(code), '-', '') = $2
              )
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(code.trim())
        .bind(normalized_code)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_session).transpose()
    }

    pub async fn pending_by_id(
        &self,
        id: Uuid,
    ) -> Result<Option<TelegramBotLinkSessionRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, user_id, code, status, chat_id, update_id, created_at, expires_at, consumed_at
            FROM telegram_bot_link_sessions
            WHERE id = $1
              AND status = 'pending'
              AND expires_at > now()
            LIMIT 1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_session).transpose()
    }

    pub async fn consume(
        &self,
        id: Uuid,
        chat_id: &str,
        update_id: i64,
    ) -> Result<TelegramBotLinkSessionRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE telegram_bot_link_sessions
            SET
                status = 'consumed',
                chat_id = $2,
                update_id = $3,
                consumed_at = now()
            WHERE id = $1
              AND status = 'pending'
              AND expires_at > now()
            RETURNING id, user_id, code, status, chat_id, update_id, created_at, expires_at, consumed_at
            "#,
        )
        .bind(id)
        .bind(chat_id)
        .bind(update_id)
        .fetch_one(&self.pool)
        .await?;

        row_to_session(row)
    }
}

pub fn new_telegram_bot_link_code() -> String {
    let compact = Uuid::new_v4().simple().to_string().to_ascii_uppercase();
    format!("{}-{}", &compact[..4], &compact[4..8])
}

pub fn normalize_telegram_bot_link_code(value: &str) -> String {
    value
        .chars()
        .filter(|value| value.is_ascii_hexdigit())
        .map(|value| value.to_ascii_uppercase())
        .collect()
}

pub fn is_current_telegram_bot_link_code(value: &str) -> bool {
    let value = value.trim();
    value.len() == 9
        && value.chars().enumerate().all(|(index, value)| {
            if index == 4 {
                value == '-'
            } else {
                value.is_ascii_hexdigit() && !value.is_ascii_lowercase()
            }
        })
}

fn row_to_session(row: sqlx::postgres::PgRow) -> Result<TelegramBotLinkSessionRecord, sqlx::Error> {
    Ok(TelegramBotLinkSessionRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        code: row.get("code"),
        status: row.get("status"),
        chat_id: row.get("chat_id"),
        update_id: row.get("update_id"),
        created_at: row.get("created_at"),
        expires_at: row.get("expires_at"),
        consumed_at: row.get("consumed_at"),
    })
}
