use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct GlobalSettingRecord {
    pub key: String,
    pub value: Value,
    pub note: Option<String>,
    pub updated_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct GlobalSettingsRepository {
    pool: PgPool,
}

impl GlobalSettingsRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list(&self) -> Result<Vec<GlobalSettingRecord>, sqlx::Error> {
        sqlx::query_as::<_, GlobalSettingRecord>(
            r#"
            SELECT key, value, note, updated_by, created_at, updated_at
            FROM global_settings
            ORDER BY key ASC
            "#,
        )
        .fetch_all(&self.pool)
        .await
    }

    pub async fn get(&self, key: &str) -> Result<Option<GlobalSettingRecord>, sqlx::Error> {
        sqlx::query_as::<_, GlobalSettingRecord>(
            r#"
            SELECT key, value, note, updated_by, created_at, updated_at
            FROM global_settings
            WHERE key = $1
            "#,
        )
        .bind(key)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn upsert(
        &self,
        key: &str,
        value: &Value,
        note: Option<&str>,
        updated_by: Uuid,
    ) -> Result<GlobalSettingRecord, sqlx::Error> {
        sqlx::query_as::<_, GlobalSettingRecord>(
            r#"
            INSERT INTO global_settings (key, value, note, updated_by)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (key)
            DO UPDATE SET
                value = EXCLUDED.value,
                note = EXCLUDED.note,
                updated_by = EXCLUDED.updated_by,
                updated_at = now()
            RETURNING key, value, note, updated_by, created_at, updated_at
            "#,
        )
        .bind(key)
        .bind(value)
        .bind(note)
        .bind(updated_by)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn delete(&self, key: &str) -> Result<Option<GlobalSettingRecord>, sqlx::Error> {
        sqlx::query_as::<_, GlobalSettingRecord>(
            r#"
            DELETE FROM global_settings
            WHERE key = $1
            RETURNING key, value, note, updated_by, created_at, updated_at
            "#,
        )
        .bind(key)
        .fetch_optional(&self.pool)
        .await
    }
}
