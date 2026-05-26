use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct TelegramControlContextRecord {
    pub user_id: Uuid,
    pub chat_id: String,
    pub last_command: Option<String>,
    pub last_message_id: Option<i64>,
    pub last_strategy_id: Option<Uuid>,
    pub last_bot_id: Option<Uuid>,
    pub last_ops_job_id: Option<Uuid>,
    pub locale: Option<String>,
    pub expires_at: Option<DateTime<Utc>>,
    pub last_result_summary: Value,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct UpsertTelegramControlContextParams {
    pub user_id: Uuid,
    pub chat_id: String,
    pub last_command: Option<String>,
    pub last_message_id: Option<i64>,
    pub last_strategy_id: Option<Uuid>,
    pub last_bot_id: Option<Uuid>,
    pub last_ops_job_id: Option<Uuid>,
    pub locale: Option<String>,
    pub last_result_summary: Value,
}

pub struct TelegramControlContextRepository {
    pool: PgPool,
}

impl TelegramControlContextRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn get(
        &self,
        user_id: Uuid,
        chat_id: &str,
    ) -> Result<Option<TelegramControlContextRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                user_id,
                chat_id,
                last_command,
                last_message_id,
                last_strategy_id,
                last_bot_id,
                last_ops_job_id,
                locale,
                expires_at,
                last_result_summary,
                updated_at
            FROM telegram_control_contexts
            WHERE user_id = $1
              AND chat_id = $2
              AND (expires_at IS NULL OR expires_at > now())
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(chat_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_context).transpose()
    }

    pub async fn upsert(
        &self,
        params: UpsertTelegramControlContextParams,
    ) -> Result<TelegramControlContextRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO telegram_control_contexts (
                user_id,
                chat_id,
                last_command,
                last_message_id,
                last_strategy_id,
                last_bot_id,
                last_ops_job_id,
                locale,
                expires_at,
                last_result_summary
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + interval '24 hours', $9)
            ON CONFLICT (user_id, chat_id)
            DO UPDATE SET
                last_command = COALESCE(EXCLUDED.last_command, telegram_control_contexts.last_command),
                last_message_id = COALESCE(EXCLUDED.last_message_id, telegram_control_contexts.last_message_id),
                last_strategy_id = COALESCE(EXCLUDED.last_strategy_id, telegram_control_contexts.last_strategy_id),
                last_bot_id = COALESCE(EXCLUDED.last_bot_id, telegram_control_contexts.last_bot_id),
                last_ops_job_id = COALESCE(EXCLUDED.last_ops_job_id, telegram_control_contexts.last_ops_job_id),
                locale = COALESCE(EXCLUDED.locale, telegram_control_contexts.locale),
                expires_at = EXCLUDED.expires_at,
                last_result_summary = EXCLUDED.last_result_summary,
                updated_at = now()
            RETURNING
                user_id,
                chat_id,
                last_command,
                last_message_id,
                last_strategy_id,
                last_bot_id,
                last_ops_job_id,
                locale,
                expires_at,
                last_result_summary,
                updated_at
            "#,
        )
        .bind(params.user_id)
        .bind(params.chat_id)
        .bind(params.last_command)
        .bind(params.last_message_id)
        .bind(params.last_strategy_id)
        .bind(params.last_bot_id)
        .bind(params.last_ops_job_id)
        .bind(params.locale)
        .bind(params.last_result_summary)
        .fetch_one(&self.pool)
        .await?;

        row_to_context(row)
    }

    pub async fn clear(&self, user_id: Uuid, chat_id: &str) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM telegram_control_contexts
            WHERE user_id = $1
              AND chat_id = $2
            "#,
        )
        .bind(user_id)
        .bind(chat_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }
}

pub fn empty_context_summary() -> Value {
    json!({})
}

fn row_to_context(row: sqlx::postgres::PgRow) -> Result<TelegramControlContextRecord, sqlx::Error> {
    Ok(TelegramControlContextRecord {
        user_id: row.get("user_id"),
        chat_id: row.get("chat_id"),
        last_command: row.get("last_command"),
        last_message_id: row.get("last_message_id"),
        last_strategy_id: row.get("last_strategy_id"),
        last_bot_id: row.get("last_bot_id"),
        last_ops_job_id: row.get("last_ops_job_id"),
        locale: row.get("locale"),
        expires_at: row.get("expires_at"),
        last_result_summary: row.get("last_result_summary"),
        updated_at: row.get("updated_at"),
    })
}
