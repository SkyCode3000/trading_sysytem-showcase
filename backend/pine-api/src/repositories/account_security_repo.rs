use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct LoginAttemptParams<'a> {
    pub email: &'a str,
    pub user_id: Option<Uuid>,
    pub success: bool,
    pub reason: Option<&'a str>,
    pub ip_hash: Option<&'a str>,
    pub user_agent: Option<&'a str>,
}

#[derive(Debug, Clone)]
pub struct LoginAttemptRecord {
    pub id: Uuid,
    pub email: String,
    pub user_id: Option<Uuid>,
    pub success: bool,
    pub reason: Option<String>,
    pub ip_hash: Option<String>,
    pub user_agent: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct AccountInviteRecord {
    pub id: Uuid,
    pub email: String,
    pub display_name: Option<String>,
    pub roles: Vec<String>,
    pub invited_by: Option<Uuid>,
    pub user_id: Option<Uuid>,
    pub expires_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct AccountSecurityTokenRecord {
    pub id: Uuid,
    pub token_type: String,
    pub user_id: Uuid,
    pub email: String,
    pub created_by: Option<Uuid>,
    pub expires_at: DateTime<Utc>,
    pub used_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub metadata: Value,
    pub created_at: DateTime<Utc>,
}

pub struct AccountSecurityRepository {
    pool: PgPool,
}

impl AccountSecurityRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn record_login_attempt(
        &self,
        params: LoginAttemptParams<'_>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO auth_login_attempts (
                id, email, user_id, success, reason, ip_hash, user_agent, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, now())
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(params.email)
        .bind(params.user_id)
        .bind(params.success)
        .bind(params.reason)
        .bind(params.ip_hash)
        .bind(params.user_agent)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn recent_failed_login_count(
        &self,
        email: &str,
        since: DateTime<Utc>,
    ) -> Result<i64, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT COUNT(*)::bigint AS total
            FROM auth_login_attempts
            WHERE email = $1
              AND success = false
              AND created_at >= $2
            "#,
        )
        .bind(email)
        .bind(since)
        .fetch_one(&self.pool)
        .await?;
        Ok(row.get("total"))
    }

    pub async fn list_login_attempts(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<LoginAttemptRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, email, user_id, success, reason, ip_hash, user_agent, created_at
            FROM auth_login_attempts
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(user_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_login_attempt).collect()
    }

    pub async fn create_invite(
        &self,
        email: &str,
        display_name: Option<&str>,
        token_hash: &str,
        roles: &[String],
        invited_by: Uuid,
        expires_at: DateTime<Utc>,
    ) -> Result<AccountInviteRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let row = sqlx::query(
            r#"
            INSERT INTO account_invites (
                id, email, display_name, token_hash, roles, invited_by, expires_at, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, now())
            RETURNING id, email, display_name, roles, invited_by, user_id, expires_at,
                      accepted_at, revoked_at, created_at
            "#,
        )
        .bind(id)
        .bind(email)
        .bind(display_name)
        .bind(token_hash)
        .bind(roles)
        .bind(invited_by)
        .bind(expires_at)
        .fetch_one(&self.pool)
        .await?;
        row_to_invite(row)
    }

    pub async fn list_invites(
        &self,
        limit: i64,
        include_closed: bool,
    ) -> Result<Vec<AccountInviteRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, email, display_name, roles, invited_by, user_id, expires_at,
                   accepted_at, revoked_at, created_at
            FROM account_invites
            WHERE $1::boolean
               OR (accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now())
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(include_closed)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(row_to_invite).collect()
    }

    pub async fn find_active_invite_by_hash(
        &self,
        token_hash: &str,
    ) -> Result<Option<AccountInviteRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, email, display_name, roles, invited_by, user_id, expires_at,
                   accepted_at, revoked_at, created_at
            FROM account_invites
            WHERE token_hash = $1
              AND accepted_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > now()
            "#,
        )
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await?;
        row.map(row_to_invite).transpose()
    }

    pub async fn accept_invite(&self, invite_id: Uuid, user_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE account_invites
            SET accepted_at = now(),
                user_id = $2
            WHERE id = $1
              AND accepted_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > now()
            "#,
        )
        .bind(invite_id)
        .bind(user_id)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn revoke_invite(&self, invite_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE account_invites
            SET revoked_at = now()
            WHERE id = $1
              AND accepted_at IS NULL
              AND revoked_at IS NULL
            "#,
        )
        .bind(invite_id)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn create_security_token(
        &self,
        token_type: &str,
        token_hash: &str,
        user_id: Uuid,
        email: &str,
        created_by: Option<Uuid>,
        expires_at: DateTime<Utc>,
        metadata: Value,
    ) -> Result<AccountSecurityTokenRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let row = sqlx::query(
            r#"
            INSERT INTO account_security_tokens (
                id, token_type, token_hash, user_id, email, created_by,
                expires_at, metadata, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
            RETURNING id, token_type, user_id, email, created_by, expires_at,
                      used_at, revoked_at, metadata, created_at
            "#,
        )
        .bind(id)
        .bind(token_type)
        .bind(token_hash)
        .bind(user_id)
        .bind(email)
        .bind(created_by)
        .bind(expires_at)
        .bind(metadata)
        .fetch_one(&self.pool)
        .await?;
        row_to_security_token(row)
    }

    pub async fn find_active_security_token(
        &self,
        token_type: &str,
        token_hash: &str,
    ) -> Result<Option<AccountSecurityTokenRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, token_type, user_id, email, created_by, expires_at,
                   used_at, revoked_at, metadata, created_at
            FROM account_security_tokens
            WHERE token_type = $1
              AND token_hash = $2
              AND used_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > now()
            "#,
        )
        .bind(token_type)
        .bind(token_hash)
        .fetch_optional(&self.pool)
        .await?;
        row.map(row_to_security_token).transpose()
    }

    pub async fn mark_security_token_used(&self, token_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE account_security_tokens
            SET used_at = now()
            WHERE id = $1
              AND used_at IS NULL
              AND revoked_at IS NULL
            "#,
        )
        .bind(token_id)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }
}

fn row_to_login_attempt(row: sqlx::postgres::PgRow) -> Result<LoginAttemptRecord, sqlx::Error> {
    Ok(LoginAttemptRecord {
        id: row.get("id"),
        email: row.get("email"),
        user_id: row.get("user_id"),
        success: row.get("success"),
        reason: row.get("reason"),
        ip_hash: row.get("ip_hash"),
        user_agent: row.get("user_agent"),
        created_at: row.get("created_at"),
    })
}

fn row_to_invite(row: sqlx::postgres::PgRow) -> Result<AccountInviteRecord, sqlx::Error> {
    Ok(AccountInviteRecord {
        id: row.get("id"),
        email: row.get("email"),
        display_name: row.get("display_name"),
        roles: row.get("roles"),
        invited_by: row.get("invited_by"),
        user_id: row.get("user_id"),
        expires_at: row.get("expires_at"),
        accepted_at: row.get("accepted_at"),
        revoked_at: row.get("revoked_at"),
        created_at: row.get("created_at"),
    })
}

fn row_to_security_token(
    row: sqlx::postgres::PgRow,
) -> Result<AccountSecurityTokenRecord, sqlx::Error> {
    Ok(AccountSecurityTokenRecord {
        id: row.get("id"),
        token_type: row.get("token_type"),
        user_id: row.get("user_id"),
        email: row.get("email"),
        created_by: row.get("created_by"),
        expires_at: row.get("expires_at"),
        used_at: row.get("used_at"),
        revoked_at: row.get("revoked_at"),
        metadata: row.get("metadata"),
        created_at: row.get("created_at"),
    })
}
