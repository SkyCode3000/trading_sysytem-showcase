//! User repository

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

use crate::repositories::telegram_bot_link_session_repo::{
    new_telegram_bot_link_code, TELEGRAM_BOT_LINK_TTL_MINUTES,
};

#[derive(Debug, Clone)]
pub struct UserRecord {
    pub id: Uuid,
    pub email: Option<String>,
    pub login_name: Option<String>,
    pub password_hash: String,
    pub status: String,
    pub email_verified_at: Option<DateTime<Utc>>,
    pub last_login_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct UserProfileRecord {
    pub user_id: Uuid,
    pub display_name: Option<String>,
    pub locale: Option<String>,
    pub timezone: Option<String>,
    pub theme_id: Option<String>,
    pub settings: Value,
}

pub struct UserRepository {
    pool: PgPool,
}

impl UserRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_user(
        &self,
        login_name: &str,
        email: Option<&str>,
        password_hash: &str,
        display_name: Option<&str>,
    ) -> Result<UserRecord, sqlx::Error> {
        let now = Utc::now();
        let id = Uuid::new_v4();
        sqlx::query(
            r#"
            INSERT INTO users (id, login_name, email, password_hash, status, created_at, updated_at)
            VALUES ($1, $2, $3, $4, 'active', $5, $5)
            "#,
        )
        .bind(id)
        .bind(login_name)
        .bind(email)
        .bind(password_hash)
        .bind(now)
        .execute(&self.pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO user_profiles (user_id, display_name, updated_at)
            VALUES ($1, $2, $3)
            "#,
        )
        .bind(id)
        .bind(display_name)
        .bind(now)
        .execute(&self.pool)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO telegram_bot_link_sessions (
                id, user_id, code, status, expires_at
            )
            VALUES ($1, $2, $3, 'pending', now() + make_interval(mins => $4::int))
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(id)
        .bind(new_telegram_bot_link_code())
        .bind(TELEGRAM_BOT_LINK_TTL_MINUTES as i32)
        .execute(&self.pool)
        .await?;

        Ok(UserRecord {
            id,
            email: email.map(ToOwned::to_owned),
            login_name: Some(login_name.to_string()),
            password_hash: password_hash.to_string(),
            status: "active".to_string(),
            created_at: now,
            updated_at: now,
            email_verified_at: None,
            last_login_at: None,
        })
    }

    pub async fn get_by_email(&self, email: &str) -> Result<Option<UserRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, email, login_name, password_hash, status, email_verified_at, last_login_at, created_at, updated_at
            FROM users
            WHERE email = $1
            "#,
        )
        .bind(email)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_user).transpose()?)
    }

    pub async fn get_by_login_name(
        &self,
        login_name: &str,
    ) -> Result<Option<UserRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, email, login_name, password_hash, status, email_verified_at, last_login_at, created_at, updated_at
            FROM users
            WHERE login_name = $1
            "#,
        )
        .bind(login_name)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_user).transpose()?)
    }

    pub async fn get_by_identifier(
        &self,
        identifier: &str,
    ) -> Result<Option<UserRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, email, login_name, password_hash, status, email_verified_at, last_login_at, created_at, updated_at
            FROM users
            WHERE email = $1
               OR login_name = $1
            "#,
        )
        .bind(identifier)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_user).transpose()?)
    }

    pub async fn get_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, email, login_name, password_hash, status, email_verified_at, last_login_at, created_at, updated_at
            FROM users
            WHERE id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_user).transpose()?)
    }

    pub async fn update_user_account(
        &self,
        id: Uuid,
        login_name: Option<&str>,
        email: Option<&str>,
        password_hash: Option<&str>,
        status: Option<&str>,
    ) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE users
            SET login_name = COALESCE($2, login_name),
                email = COALESCE($3, email),
                password_hash = COALESCE($4, password_hash),
                status = COALESCE($5, status),
                updated_at = now()
            WHERE id = $1
              AND status <> 'system'
            "#,
        )
        .bind(id)
        .bind(login_name)
        .bind(email)
        .bind(password_hash)
        .bind(status)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    pub async fn update_last_login(&self, id: Uuid) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE users
            SET last_login_at = now(),
                updated_at = now()
            WHERE id = $1
            "#,
        )
        .bind(id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn mark_email_verified(&self, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE users
            SET email_verified_at = COALESCE(email_verified_at, now()),
                updated_at = now()
            WHERE id = $1
            "#,
        )
        .bind(id)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn get_profile(&self, id: Uuid) -> Result<Option<UserProfileRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT user_id, display_name, locale, timezone, theme_id, settings
            FROM user_profiles
            WHERE user_id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_profile).transpose()?)
    }

    pub async fn find_profile_by_telegram_chat_id(
        &self,
        chat_id: &str,
    ) -> Result<Option<UserProfileRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT user_id, display_name, locale, timezone, theme_id, settings
            FROM user_profiles
            WHERE settings #>> '{notifications,channels,telegram_chat_id}' = $1
               OR settings #>> '{notifications,telegram_chat_id}' = $1
            ORDER BY updated_at DESC
            LIMIT 1
            "#,
        )
        .bind(chat_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_profile).transpose()?)
    }

    pub async fn list_profiles_with_telegram_chat(
        &self,
    ) -> Result<Vec<UserProfileRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT user_id, display_name, locale, timezone, theme_id, settings
            FROM user_profiles
            WHERE COALESCE(
                NULLIF(settings #>> '{notifications,channels,telegram_chat_id}', ''),
                NULLIF(settings #>> '{notifications,telegram_chat_id}', '')
            ) IS NOT NULL
            ORDER BY updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_profile).collect()
    }

    pub async fn list_profiles_for_telegram_polling(
        &self,
    ) -> Result<Vec<UserProfileRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT user_id, display_name, locale, timezone, theme_id, settings
            FROM user_profiles
            WHERE COALESCE(
                NULLIF(settings #>> '{notifications,channels,telegram_chat_id}', ''),
                NULLIF(settings #>> '{notifications,telegram_chat_id}', ''),
                NULLIF(settings #>> '{telegram,bot_token}', '')
            ) IS NOT NULL
            ORDER BY updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_profile).collect()
    }

    pub async fn update_profile(
        &self,
        id: Uuid,
        display_name: Option<String>,
        locale: Option<String>,
        timezone: Option<String>,
        theme_id: Option<String>,
        settings: Option<Value>,
    ) -> Result<Option<UserProfileRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            UPDATE user_profiles
            SET display_name = COALESCE($2, display_name),
                locale = COALESCE($3, locale),
                timezone = COALESCE($4, timezone),
                theme_id = COALESCE($5, theme_id),
                settings = COALESCE($6, settings),
                updated_at = $7
            WHERE user_id = $1
            RETURNING user_id, display_name, locale, timezone, theme_id, settings
            "#,
        )
        .bind(id)
        .bind(display_name)
        .bind(locale)
        .bind(timezone)
        .bind(theme_id)
        .bind(settings)
        .bind(Utc::now())
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_profile).transpose()?)
    }
}

fn row_to_user(row: sqlx::postgres::PgRow) -> Result<UserRecord, sqlx::Error> {
    Ok(UserRecord {
        id: row.get("id"),
        email: row.get("email"),
        login_name: row.get("login_name"),
        password_hash: row.get("password_hash"),
        status: row.get("status"),
        email_verified_at: row.get("email_verified_at"),
        last_login_at: row.get("last_login_at"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}

fn row_to_profile(row: sqlx::postgres::PgRow) -> Result<UserProfileRecord, sqlx::Error> {
    Ok(UserProfileRecord {
        user_id: row.get("user_id"),
        display_name: row.get("display_name"),
        locale: row.get("locale"),
        timezone: row.get("timezone"),
        theme_id: row.get("theme_id"),
        settings: row.get("settings"),
    })
}
