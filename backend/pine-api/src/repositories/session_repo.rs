//! Session repository

use chrono::{DateTime, Utc};
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SessionRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub token_hash: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub user_agent: Option<String>,
    pub ip_hash: Option<String>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub revoked_by: Option<Uuid>,
    pub revoke_reason: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SessionMetadata<'a> {
    pub user_agent: Option<&'a str>,
    pub ip_hash: Option<&'a str>,
}

pub struct SessionRepository {
    pool: PgPool,
}

impl SessionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create(
        &self,
        user_id: Uuid,
        token_hash: &str,
        expires_at: DateTime<Utc>,
        metadata: Option<&SessionMetadata<'_>>,
    ) -> Result<SessionRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        let user_agent = metadata.and_then(|metadata| metadata.user_agent);
        let ip_hash = metadata.and_then(|metadata| metadata.ip_hash);
        sqlx::query(
            r#"
            INSERT INTO sessions (
                id, user_id, token_hash, created_at, expires_at, user_agent, ip_hash, last_used_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $4)
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(token_hash)
        .bind(now)
        .bind(expires_at)
        .bind(user_agent)
        .bind(ip_hash)
        .execute(&self.pool)
        .await?;

        Ok(SessionRecord {
            id,
            user_id,
            token_hash: token_hash.to_string(),
            created_at: now,
            expires_at,
            revoked_at: None,
            user_agent: user_agent.map(ToOwned::to_owned),
            ip_hash: ip_hash.map(ToOwned::to_owned),
            last_used_at: Some(now),
            revoked_by: None,
            revoke_reason: None,
        })
    }

    pub async fn find_active_by_hash(
        &self,
        token_hash: &str,
    ) -> Result<Option<SessionRecord>, sqlx::Error> {
        let row = sqlx::query_as::<_, SessionRecord>(
            r#"
            SELECT id, user_id, token_hash, created_at, expires_at, revoked_at,
                   user_agent, ip_hash, last_used_at, revoked_by, revoke_reason
            FROM sessions
            WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
            "#,
        )
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row)
    }

    pub async fn list_by_user(&self, user_id: Uuid) -> Result<Vec<SessionRecord>, sqlx::Error> {
        let rows = sqlx::query_as::<_, SessionRecord>(
            r#"
            SELECT id, user_id, token_hash, created_at, expires_at, revoked_at,
                   user_agent, ip_hash, last_used_at, revoked_by, revoke_reason
            FROM sessions
            WHERE user_id = $1
            ORDER BY revoked_at IS NULL DESC, last_used_at DESC NULLS LAST, created_at DESC
            LIMIT 100
            "#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;
        Ok(rows)
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<SessionRecord>, sqlx::Error> {
        let row = sqlx::query_as::<_, SessionRecord>(
            r#"
            SELECT id, user_id, token_hash, created_at, expires_at, revoked_at,
                   user_agent, ip_hash, last_used_at, revoked_by, revoke_reason
            FROM sessions
            WHERE id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;
        Ok(row)
    }

    pub async fn touch(&self, id: Uuid) -> Result<(), sqlx::Error> {
        sqlx::query("UPDATE sessions SET last_used_at = now() WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn revoke(&self, id: Uuid) -> Result<(), sqlx::Error> {
        self.revoke_with_reason(id, None, None).await
    }

    pub async fn revoke_with_reason(
        &self,
        id: Uuid,
        revoked_by: Option<Uuid>,
        reason: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE sessions
            SET revoked_at = COALESCE(revoked_at, now()),
                revoked_by = COALESCE($2, revoked_by),
                revoke_reason = COALESCE($3, revoke_reason)
            WHERE id = $1
            "#,
        )
        .bind(id)
        .bind(revoked_by)
        .bind(reason)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn revoke_active_for_user(
        &self,
        user_id: Uuid,
        revoked_by: Option<Uuid>,
        reason: Option<&str>,
    ) -> Result<Vec<SessionRecord>, sqlx::Error> {
        let sessions = self.list_by_user(user_id).await?;
        sqlx::query(
            r#"
            UPDATE sessions
            SET revoked_at = COALESCE(revoked_at, now()),
                revoked_by = COALESCE($2, revoked_by),
                revoke_reason = COALESCE($3, revoke_reason)
            WHERE user_id = $1
              AND revoked_at IS NULL
            "#,
        )
        .bind(user_id)
        .bind(revoked_by)
        .bind(reason)
        .execute(&self.pool)
        .await?;
        Ok(sessions
            .into_iter()
            .filter(|session| session.revoked_at.is_none())
            .collect())
    }
}
