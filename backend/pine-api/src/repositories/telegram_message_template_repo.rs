use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct TelegramMessageTemplateRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub name: String,
    pub description: String,
    pub template_kind: String,
    pub body: String,
    pub parse_mode: String,
    pub buttons: Value,
    pub settings: Value,
    pub is_default: bool,
    pub is_enabled: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct TelegramMessageTemplateRepository {
    pool: PgPool,
}

pub struct CreateTelegramMessageTemplateParams<'a> {
    pub user_id: Uuid,
    pub name: &'a str,
    pub description: &'a str,
    pub template_kind: &'a str,
    pub body: &'a str,
    pub parse_mode: &'a str,
    pub buttons: &'a Value,
    pub settings: &'a Value,
    pub is_default: bool,
    pub is_enabled: bool,
}

#[derive(Debug, Default)]
pub struct UpdateTelegramMessageTemplateParams {
    pub name: Option<String>,
    pub description: Option<String>,
    pub body: Option<String>,
    pub parse_mode: Option<String>,
    pub buttons: Option<Value>,
    pub settings: Option<Value>,
    pub is_default: Option<bool>,
    pub is_enabled: Option<bool>,
}

impl TelegramMessageTemplateRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_for_user(
        &self,
        user_id: Uuid,
        template_kind: Option<&str>,
    ) -> Result<Vec<TelegramMessageTemplateRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                name,
                description,
                template_kind,
                body,
                parse_mode,
                buttons,
                settings,
                is_default,
                is_enabled,
                created_at,
                updated_at
            FROM telegram_message_templates
            WHERE user_id = $1
              AND ($2::TEXT IS NULL OR template_kind = $2)
            ORDER BY is_default DESC, created_at DESC
            "#,
        )
        .bind(user_id)
        .bind(template_kind)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter()
            .map(row_to_telegram_message_template)
            .collect()
    }

    pub async fn get_for_user(
        &self,
        user_id: Uuid,
        id: Uuid,
    ) -> Result<Option<TelegramMessageTemplateRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                name,
                description,
                template_kind,
                body,
                parse_mode,
                buttons,
                settings,
                is_default,
                is_enabled,
                created_at,
                updated_at
            FROM telegram_message_templates
            WHERE user_id = $1
              AND id = $2
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_telegram_message_template).transpose()
    }

    pub async fn create(
        &self,
        params: CreateTelegramMessageTemplateParams<'_>,
    ) -> Result<TelegramMessageTemplateRecord, sqlx::Error> {
        if params.is_default {
            self.clear_default(params.user_id, params.template_kind)
                .await?;
        }

        let row = sqlx::query(
            r#"
            INSERT INTO telegram_message_templates (
                id,
                user_id,
                name,
                description,
                template_kind,
                body,
                parse_mode,
                buttons,
                settings,
                is_default,
                is_enabled
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING
                id,
                user_id,
                name,
                description,
                template_kind,
                body,
                parse_mode,
                buttons,
                settings,
                is_default,
                is_enabled,
                created_at,
                updated_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.name)
        .bind(params.description)
        .bind(params.template_kind)
        .bind(params.body)
        .bind(params.parse_mode)
        .bind(params.buttons)
        .bind(params.settings)
        .bind(params.is_default)
        .bind(params.is_enabled)
        .fetch_one(&self.pool)
        .await?;

        row_to_telegram_message_template(row)
    }

    pub async fn update(
        &self,
        user_id: Uuid,
        id: Uuid,
        params: UpdateTelegramMessageTemplateParams,
    ) -> Result<Option<TelegramMessageTemplateRecord>, sqlx::Error> {
        if params.is_default == Some(true) {
            if let Some(existing) = self.get_for_user(user_id, id).await? {
                self.clear_default(user_id, &existing.template_kind).await?;
            }
        }

        let row = sqlx::query(
            r#"
            UPDATE telegram_message_templates
            SET
                name = COALESCE($3, name),
                description = COALESCE($4, description),
                body = COALESCE($5, body),
                parse_mode = COALESCE($6, parse_mode),
                buttons = COALESCE($7, buttons),
                settings = COALESCE($8, settings),
                is_default = COALESCE($9, is_default),
                is_enabled = COALESCE($10, is_enabled),
                updated_at = now()
            WHERE user_id = $1
              AND id = $2
            RETURNING
                id,
                user_id,
                name,
                description,
                template_kind,
                body,
                parse_mode,
                buttons,
                settings,
                is_default,
                is_enabled,
                created_at,
                updated_at
            "#,
        )
        .bind(user_id)
        .bind(id)
        .bind(params.name)
        .bind(params.description)
        .bind(params.body)
        .bind(params.parse_mode)
        .bind(params.buttons)
        .bind(params.settings)
        .bind(params.is_default)
        .bind(params.is_enabled)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_telegram_message_template).transpose()
    }

    pub async fn delete_for_user(&self, user_id: Uuid, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM telegram_message_templates
            WHERE user_id = $1
              AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    async fn clear_default(&self, user_id: Uuid, template_kind: &str) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE telegram_message_templates
            SET is_default = false,
                updated_at = now()
            WHERE user_id = $1
              AND template_kind = $2
              AND is_default = true
            "#,
        )
        .bind(user_id)
        .bind(template_kind)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}

fn row_to_telegram_message_template(
    row: sqlx::postgres::PgRow,
) -> Result<TelegramMessageTemplateRecord, sqlx::Error> {
    Ok(TelegramMessageTemplateRecord {
        id: row.try_get("id")?,
        user_id: row.try_get("user_id")?,
        name: row.try_get("name")?,
        description: row.try_get("description")?,
        template_kind: row.try_get("template_kind")?,
        body: row.try_get("body")?,
        parse_mode: row.try_get("parse_mode")?,
        buttons: row.try_get("buttons")?,
        settings: row.try_get("settings")?,
        is_default: row.try_get("is_default")?,
        is_enabled: row.try_get("is_enabled")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}
