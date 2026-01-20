//! Bot repository

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct BotRecord {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub strategy_id: Option<Uuid>,
    pub status: String,
    pub symbol: String,
    pub timeframe: String,
    pub mode: String,
    pub config: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct BotRepository {
    pool: PgPool,
}

impl BotRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create(
        &self,
        owner_id: Uuid,
        strategy_id: Option<Uuid>,
        symbol: &str,
        timeframe: &str,
        mode: &str,
        config: Value,
    ) -> Result<BotRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query(
            r#"
            INSERT INTO bots (id, owner_id, strategy_id, status, symbol, timeframe, mode, config, created_at, updated_at)
            VALUES ($1, $2, $3, 'stopped', $4, $5, $6, $7, $8, $8)
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .bind(strategy_id)
        .bind(symbol)
        .bind(timeframe)
        .bind(mode)
        .bind(config.clone())
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(BotRecord {
            id,
            owner_id,
            strategy_id,
            status: "stopped".to_string(),
            symbol: symbol.to_string(),
            timeframe: timeframe.to_string(),
            mode: mode.to_string(),
            config,
            created_at: now,
            updated_at: now,
        })
    }

    pub async fn list_owned(&self, owner_id: Uuid) -> Result<Vec<BotRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, owner_id, strategy_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE owner_id = $1
            ORDER BY updated_at DESC
            "#,
        )
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_bot).collect()
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<BotRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, owner_id, strategy_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_bot).transpose()?)
    }

    pub async fn update_status(
        &self,
        id: Uuid,
        owner_id: Uuid,
        status: &str,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            UPDATE bots
            SET status = $3, updated_at = $4
            WHERE id = $1 AND owner_id = $2
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .bind(status)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}

fn row_to_bot(row: sqlx::postgres::PgRow) -> Result<BotRecord, sqlx::Error> {
    Ok(BotRecord {
        id: row.get("id"),
        owner_id: row.get("owner_id"),
        strategy_id: row.get("strategy_id"),
        status: row.get("status"),
        symbol: row.get("symbol"),
        timeframe: row.get("timeframe"),
        mode: row.get("mode"),
        config: row.get("config"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}
