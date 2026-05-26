use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct OpsConfirmationRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub capability_id: String,
    pub surface: String,
    pub request_id: String,
    pub token: String,
    pub chat_id: Option<String>,
    pub params_hash: Option<String>,
    pub params_preview: Value,
    pub status: String,
    pub expires_at: DateTime<Utc>,
    pub consumed_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct OpsConfirmationRepository {
    pool: PgPool,
}

pub struct CreateOpsConfirmationParams<'a> {
    pub user_id: Uuid,
    pub capability_id: &'a str,
    pub surface: &'a str,
    pub request_id: &'a str,
    pub token: &'a str,
    pub chat_id: Option<&'a str>,
    pub params_hash: &'a str,
    pub params_preview: &'a Value,
    pub ttl_minutes: i64,
}

impl OpsConfirmationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn find_pending_by_request_id(
        &self,
        user_id: Uuid,
        request_id: &str,
    ) -> Result<Option<OpsConfirmationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                capability_id,
                surface,
                request_id,
                token,
                chat_id,
                params_hash,
                params_preview,
                status,
                expires_at,
                consumed_at,
                created_at,
                updated_at
            FROM ops_confirmations
            WHERE user_id = $1
              AND request_id = $2
              AND status = 'pending'
              AND expires_at > now()
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(request_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_ops_confirmation).transpose()
    }

    pub async fn find_pending_by_token(
        &self,
        user_id: Uuid,
        token: &str,
    ) -> Result<Option<OpsConfirmationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT
                id,
                user_id,
                capability_id,
                surface,
                request_id,
                token,
                chat_id,
                params_hash,
                params_preview,
                status,
                expires_at,
                consumed_at,
                created_at,
                updated_at
            FROM ops_confirmations
            WHERE user_id = $1
              AND token = $2
              AND status = 'pending'
              AND expires_at > now()
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(token)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_ops_confirmation).transpose()
    }

    pub async fn expire_pending_by_request_id(
        &self,
        user_id: Uuid,
        request_id: &str,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE ops_confirmations
            SET
                status = 'expired',
                updated_at = now()
            WHERE user_id = $1
              AND request_id = $2
              AND status = 'pending'
              AND expires_at <= now()
            "#,
        )
        .bind(user_id)
        .bind(request_id)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn create_pending(
        &self,
        params: CreateOpsConfirmationParams<'_>,
    ) -> Result<OpsConfirmationRecord, sqlx::Error> {
        let row = sqlx::query(
            r#"
            INSERT INTO ops_confirmations (
                id,
                user_id,
                capability_id,
                surface,
                request_id,
                token,
                chat_id,
                params_hash,
                params_preview,
                status,
                expires_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', now() + ($10::text || ' minutes')::interval)
            RETURNING
                id,
                user_id,
                capability_id,
                surface,
                request_id,
                token,
                chat_id,
                params_hash,
                params_preview,
                status,
                expires_at,
                consumed_at,
                created_at,
                updated_at
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.user_id)
        .bind(params.capability_id)
        .bind(params.surface)
        .bind(params.request_id)
        .bind(params.token)
        .bind(params.chat_id)
        .bind(params.params_hash)
        .bind(params.params_preview)
        .bind(params.ttl_minutes)
        .fetch_one(&self.pool)
        .await?;

        row_to_ops_confirmation(row)
    }

    pub async fn consume_pending(
        &self,
        user_id: Uuid,
        capability_id: &str,
        surface: &str,
        request_id: &str,
        token: &str,
        chat_id: Option<&str>,
        params_hash: &str,
    ) -> Result<Option<OpsConfirmationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE ops_confirmations
            SET
                status = 'consumed',
                consumed_at = now(),
                updated_at = now()
            WHERE user_id = $1
              AND capability_id = $2
              AND surface = $3
              AND request_id = $4
              AND token = $5
              AND chat_id IS NOT DISTINCT FROM $6
              AND params_hash = $7
              AND status = 'pending'
              AND expires_at > now()
            RETURNING
                id,
                user_id,
                capability_id,
                surface,
                request_id,
                token,
                chat_id,
                params_hash,
                params_preview,
                status,
                expires_at,
                consumed_at,
                created_at,
                updated_at
            "#,
        )
        .bind(user_id)
        .bind(capability_id)
        .bind(surface)
        .bind(request_id)
        .bind(token)
        .bind(chat_id)
        .bind(params_hash)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_ops_confirmation).transpose()
    }

    pub async fn cancel_pending_by_token(
        &self,
        user_id: Uuid,
        surface: &str,
        token: &str,
        chat_id: Option<&str>,
    ) -> Result<Option<OpsConfirmationRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE ops_confirmations
            SET
                status = 'canceled',
                updated_at = now()
            WHERE user_id = $1
              AND surface = $2
              AND token = $3
              AND chat_id IS NOT DISTINCT FROM $4
              AND status = 'pending'
              AND expires_at > now()
            RETURNING
                id,
                user_id,
                capability_id,
                surface,
                request_id,
                token,
                chat_id,
                params_hash,
                params_preview,
                status,
                expires_at,
                consumed_at,
                created_at,
                updated_at
            "#,
        )
        .bind(user_id)
        .bind(surface)
        .bind(token)
        .bind(chat_id)
        .fetch_optional(&self.pool)
        .await?;

        row.map(row_to_ops_confirmation).transpose()
    }
}

fn row_to_ops_confirmation(
    row: sqlx::postgres::PgRow,
) -> Result<OpsConfirmationRecord, sqlx::Error> {
    Ok(OpsConfirmationRecord {
        id: row.get("id"),
        user_id: row.get("user_id"),
        capability_id: row.get("capability_id"),
        surface: row.get("surface"),
        request_id: row.get("request_id"),
        token: row.get("token"),
        chat_id: row.get("chat_id"),
        params_hash: row.get("params_hash"),
        params_preview: row.get("params_preview"),
        status: row.get("status"),
        expires_at: row.get("expires_at"),
        consumed_at: row.get("consumed_at"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}
