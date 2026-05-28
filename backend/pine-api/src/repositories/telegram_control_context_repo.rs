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
    pub active_message_id: Option<i64>,
    pub active_screen: Option<String>,
    pub active_entity_type: Option<String>,
    pub active_script_id: Option<Uuid>,
    pub active_bot_id: Option<Uuid>,
    pub active_symbol: Option<String>,
    pub active_timeframe: Option<String>,
    pub active_page: Option<i64>,
    pub active_view: Option<String>,
    pub active_route_version: i64,
    pub last_control_message_at: Option<DateTime<Utc>>,
    pub reply_keyboard_version: Option<String>,
    pub pending_input: Option<Value>,
    pub pending_input_expires_at: Option<DateTime<Utc>>,
    pub locale: Option<String>,
    pub expires_at: Option<DateTime<Utc>>,
    pub last_result_summary: Value,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TelegramActivePanelRoute {
    pub screen: Option<String>,
    pub entity_type: Option<String>,
    pub script_id: Option<Uuid>,
    pub bot_id: Option<Uuid>,
    pub symbol: Option<String>,
    pub timeframe: Option<String>,
    pub page: Option<i64>,
    pub view: Option<String>,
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
    pub active_message_id: Option<i64>,
    pub active_route: Option<TelegramActivePanelRoute>,
    pub last_control_message_at: Option<DateTime<Utc>>,
    pub reply_keyboard_version: Option<String>,
    pub pending_input: Option<Value>,
    pub pending_input_expires_at: Option<DateTime<Utc>>,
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
                active_message_id,
                active_screen,
                active_entity_type,
                active_script_id,
                active_bot_id,
                active_symbol,
                active_timeframe,
                active_page,
                active_view,
                active_route_version,
                last_control_message_at,
                reply_keyboard_version,
                pending_input,
                pending_input_expires_at,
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
        let UpsertTelegramControlContextParams {
            user_id,
            chat_id,
            last_command,
            last_message_id,
            last_strategy_id,
            last_bot_id,
            last_ops_job_id,
            active_message_id,
            active_route,
            last_control_message_at,
            reply_keyboard_version,
            pending_input,
            pending_input_expires_at,
            locale,
            last_result_summary,
        } = params;
        let active_route = active_route.unwrap_or_default();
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
                last_result_summary,
                active_message_id,
                active_screen,
                active_entity_type,
                active_script_id,
                active_bot_id,
                active_symbol,
                active_timeframe,
                active_page,
                active_view,
                active_route_version,
                last_control_message_at,
                reply_keyboard_version,
                pending_input,
                pending_input_expires_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, now() + interval '24 hours', $9,
                $10, $11, $12, $13, $14, $15, $16, $17, $18,
                CASE WHEN $11::text IS NULL THEN 0 ELSE 1 END,
                $19, $20, $21, $22
            )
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
                active_message_id = COALESCE(EXCLUDED.active_message_id, telegram_control_contexts.active_message_id),
                active_route_version = CASE
                    WHEN EXCLUDED.active_screen IS NOT NULL AND (
                        telegram_control_contexts.active_screen IS DISTINCT FROM EXCLUDED.active_screen
                        OR telegram_control_contexts.active_entity_type IS DISTINCT FROM EXCLUDED.active_entity_type
                        OR telegram_control_contexts.active_script_id IS DISTINCT FROM EXCLUDED.active_script_id
                        OR telegram_control_contexts.active_bot_id IS DISTINCT FROM EXCLUDED.active_bot_id
                        OR telegram_control_contexts.active_symbol IS DISTINCT FROM EXCLUDED.active_symbol
                        OR telegram_control_contexts.active_timeframe IS DISTINCT FROM EXCLUDED.active_timeframe
                        OR telegram_control_contexts.active_page IS DISTINCT FROM EXCLUDED.active_page
                        OR telegram_control_contexts.active_view IS DISTINCT FROM EXCLUDED.active_view
                    )
                    THEN telegram_control_contexts.active_route_version + 1
                    ELSE telegram_control_contexts.active_route_version
                END,
                active_screen = COALESCE(EXCLUDED.active_screen, telegram_control_contexts.active_screen),
                active_entity_type = COALESCE(EXCLUDED.active_entity_type, telegram_control_contexts.active_entity_type),
                active_script_id = COALESCE(EXCLUDED.active_script_id, telegram_control_contexts.active_script_id),
                active_bot_id = COALESCE(EXCLUDED.active_bot_id, telegram_control_contexts.active_bot_id),
                active_symbol = COALESCE(EXCLUDED.active_symbol, telegram_control_contexts.active_symbol),
                active_timeframe = COALESCE(EXCLUDED.active_timeframe, telegram_control_contexts.active_timeframe),
                active_page = COALESCE(EXCLUDED.active_page, telegram_control_contexts.active_page),
                active_view = COALESCE(EXCLUDED.active_view, telegram_control_contexts.active_view),
                last_control_message_at = COALESCE(EXCLUDED.last_control_message_at, telegram_control_contexts.last_control_message_at),
                reply_keyboard_version = COALESCE(EXCLUDED.reply_keyboard_version, telegram_control_contexts.reply_keyboard_version),
                pending_input = EXCLUDED.pending_input,
                pending_input_expires_at = EXCLUDED.pending_input_expires_at,
                updated_at = now()
            RETURNING
                user_id,
                chat_id,
                last_command,
                last_message_id,
                last_strategy_id,
                last_bot_id,
                last_ops_job_id,
                active_message_id,
                active_screen,
                active_entity_type,
                active_script_id,
                active_bot_id,
                active_symbol,
                active_timeframe,
                active_page,
                active_view,
                active_route_version,
                last_control_message_at,
                reply_keyboard_version,
                pending_input,
                pending_input_expires_at,
                locale,
                expires_at,
                last_result_summary,
                updated_at
            "#,
        )
        .bind(user_id)
        .bind(chat_id)
        .bind(last_command)
        .bind(last_message_id)
        .bind(last_strategy_id)
        .bind(last_bot_id)
        .bind(last_ops_job_id)
        .bind(locale)
        .bind(last_result_summary)
        .bind(active_message_id)
        .bind(active_route.screen)
        .bind(active_route.entity_type)
        .bind(active_route.script_id)
        .bind(active_route.bot_id)
        .bind(active_route.symbol)
        .bind(active_route.timeframe)
        .bind(active_route.page)
        .bind(active_route.view)
        .bind(last_control_message_at)
        .bind(reply_keyboard_version)
        .bind(pending_input)
        .bind(pending_input_expires_at)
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
        active_message_id: row.get("active_message_id"),
        active_screen: row.get("active_screen"),
        active_entity_type: row.get("active_entity_type"),
        active_script_id: row.get("active_script_id"),
        active_bot_id: row.get("active_bot_id"),
        active_symbol: row.get("active_symbol"),
        active_timeframe: row.get("active_timeframe"),
        active_page: row.get("active_page"),
        active_view: row.get("active_view"),
        active_route_version: row.get("active_route_version"),
        last_control_message_at: row.get("last_control_message_at"),
        reply_keyboard_version: row.get("reply_keyboard_version"),
        pending_input: row.get("pending_input"),
        pending_input_expires_at: row.get("pending_input_expires_at"),
        locale: row.get("locale"),
        expires_at: row.get("expires_at"),
        last_result_summary: row.get("last_result_summary"),
        updated_at: row.get("updated_at"),
    })
}
