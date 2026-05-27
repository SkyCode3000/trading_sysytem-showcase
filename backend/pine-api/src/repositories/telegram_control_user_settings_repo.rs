use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct TelegramControlUserSettingsRecord {
    pub user_id: Uuid,
    pub chat_id: String,
    pub settings: Value,
    pub updated_at: DateTime<Utc>,
}

pub struct TelegramControlUserSettingsRepository {
    pool: PgPool,
}

impl TelegramControlUserSettingsRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn get(
        &self,
        user_id: Uuid,
        chat_id: &str,
    ) -> Result<Option<TelegramControlUserSettingsRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT user_id, chat_id, settings, updated_at
            FROM telegram_control_user_settings
            WHERE user_id = $1
              AND chat_id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(chat_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_settings).transpose()
    }

    pub async fn upsert(
        &self,
        user_id: Uuid,
        chat_id: &str,
        settings: Value,
    ) -> Result<TelegramControlUserSettingsRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO telegram_control_user_settings (user_id, chat_id, settings)
            VALUES ($1, $2, $3)
            ON CONFLICT (user_id, chat_id)
            DO UPDATE SET
                settings = EXCLUDED.settings,
                updated_at = now()
            RETURNING user_id, chat_id, settings, updated_at
            "#,
        )
        .bind(user_id)
        .bind(chat_id)
        .bind(settings)
        .fetch_one(&self.pool)
        .await?;

        row_to_settings(row)
    }
}

pub fn empty_telegram_control_user_settings() -> Value {
    json!({})
}

fn row_to_settings(
    row: sqlx::postgres::PgRow,
) -> Result<TelegramControlUserSettingsRecord, sqlx::Error> {
    Ok(TelegramControlUserSettingsRecord {
        user_id: row.get("user_id"),
        chat_id: row.get("chat_id"),
        settings: row.get("settings"),
        updated_at: row.get("updated_at"),
    })
}
