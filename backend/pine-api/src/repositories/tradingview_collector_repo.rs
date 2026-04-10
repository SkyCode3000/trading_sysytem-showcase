use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use sqlx::Row;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct TradingViewCollectorStateRecord {
    pub user_id: Uuid,
    pub session_id: String,
    pub status: String,
    pub config: Value,
    pub snapshot: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct TradingViewCollectorRepository {
    pool: PgPool,
}

impl TradingViewCollectorRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn upsert_state(
        &self,
        user_id: Uuid,
        session_id: &str,
        status: &str,
        config: &Value,
        snapshot: &Value,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO tradingview_collector_state (
                user_id,
                session_id,
                status,
                config,
                snapshot,
                created_at,
                updated_at
            )
            VALUES ($1, $2, $3, $4, $5, now(), now())
            ON CONFLICT (user_id) DO UPDATE SET
                session_id = EXCLUDED.session_id,
                status = EXCLUDED.status,
                config = EXCLUDED.config,
                snapshot = EXCLUDED.snapshot,
                updated_at = now()
            "#,
        )
        .bind(user_id)
        .bind(session_id)
        .bind(status)
        .bind(config)
        .bind(snapshot)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn get_state(
        &self,
        user_id: Uuid,
    ) -> Result<Option<TradingViewCollectorStateRecord>, sqlx::Error> {
        sqlx::query(
            r#"
            SELECT
                user_id,
                session_id,
                status,
                config,
                snapshot,
                created_at,
                updated_at
            FROM tradingview_collector_state
            WHERE user_id = $1
            "#,
        )
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await
        .map(|row| {
            row.map(|row| TradingViewCollectorStateRecord {
                user_id: row.get("user_id"),
                session_id: row.get("session_id"),
                status: row.get("status"),
                config: row.get("config"),
                snapshot: row.get("snapshot"),
                created_at: row.get("created_at"),
                updated_at: row.get("updated_at"),
            })
        })
    }

    pub async fn list_running_states(
        &self,
    ) -> Result<Vec<TradingViewCollectorStateRecord>, sqlx::Error> {
        sqlx::query(
            r#"
            SELECT
                user_id,
                session_id,
                status,
                config,
                snapshot,
                created_at,
                updated_at
            FROM tradingview_collector_state
            WHERE status = 'running'
            ORDER BY updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|row| TradingViewCollectorStateRecord {
                    user_id: row.get("user_id"),
                    session_id: row.get("session_id"),
                    status: row.get("status"),
                    config: row.get("config"),
                    snapshot: row.get("snapshot"),
                    created_at: row.get("created_at"),
                    updated_at: row.get("updated_at"),
                })
                .collect()
        })
    }
}
