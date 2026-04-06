//! Bot repository

use chrono::{DateTime, TimeZone, Utc};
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

#[derive(Debug, Clone)]
pub struct BotRunRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub status: String,
    pub started_at: DateTime<Utc>,
    pub stopped_at: Option<DateTime<Utc>>,
    pub reason: Option<String>,
    pub stats: Value,
}

#[derive(Debug, Clone)]
pub struct BotOrderRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub order_id: Option<String>,
    pub side: String,
    pub order_type: String,
    pub qty: f64,
    pub price: Option<f64>,
    pub status: String,
    pub filled_qty: f64,
    pub avg_fill_price: Option<f64>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct BotFillRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub order_id: Option<String>,
    pub price: f64,
    pub qty: f64,
    pub fee: f64,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct BotLogRecord {
    pub id: Uuid,
    pub bot_id: Uuid,
    pub run_id: Option<Uuid>,
    pub level: String,
    pub message: String,
    pub context: Value,
    pub created_at: DateTime<Utc>,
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

    pub async fn delete_owned(&self, id: Uuid, owner_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM bots
            WHERE id = $1 AND owner_id = $2
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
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

    pub async fn create_run(
        &self,
        bot_id: Uuid,
        status: &str,
    ) -> Result<BotRunRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        let stats = serde_json::json!({});
        sqlx::query(
            r#"
            INSERT INTO bot_runs (id, bot_id, status, started_at, stats)
            VALUES ($1, $2, $3, $4, $5)
            "#,
        )
        .bind(id)
        .bind(bot_id)
        .bind(status)
        .bind(now)
        .bind(stats.clone())
        .execute(&self.pool)
        .await?;

        Ok(BotRunRecord {
            id,
            bot_id,
            status: status.to_string(),
            started_at: now,
            stopped_at: None,
            reason: None,
            stats,
        })
    }

    pub async fn update_run_status(
        &self,
        run_id: Uuid,
        status: &str,
        reason: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            UPDATE bot_runs
            SET status = $2,
                stopped_at = COALESCE(stopped_at, $3),
                reason = COALESCE($4, reason)
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(status)
        .bind(now)
        .bind(reason)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn update_run_stats(&self, run_id: Uuid, stats: Value) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE bot_runs
            SET stats = $2
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(stats)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn latest_run(&self, bot_id: Uuid) -> Result<Option<BotRunRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, bot_id, status, started_at, stopped_at, reason, stats
            FROM bot_runs
            WHERE bot_id = $1
            ORDER BY started_at DESC
            LIMIT 1
            "#,
        )
        .bind(bot_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_run).transpose()?)
    }

    pub async fn upsert_bot_order(
        &self,
        bot_id: Uuid,
        order_id: Option<&str>,
        side: &str,
        order_type: &str,
        qty: f64,
        price: Option<f64>,
        status: &str,
        filled_qty: f64,
        avg_fill_price: Option<f64>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            INSERT INTO bot_orders
              (id, bot_id, order_id, side, order_type, qty, price, status, filled_qty, avg_fill_price, created_at)
            VALUES
              ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            ON CONFLICT (bot_id, order_id)
            DO UPDATE SET status = EXCLUDED.status,
                          filled_qty = EXCLUDED.filled_qty,
                          avg_fill_price = EXCLUDED.avg_fill_price
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(bot_id)
        .bind(order_id)
        .bind(side)
        .bind(order_type)
        .bind(qty)
        .bind(price)
        .bind(status)
        .bind(filled_qty)
        .bind(avg_fill_price)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn insert_bot_fills(
        &self,
        bot_id: Uuid,
        fills: &[crate::paper_trade::PaperFill],
    ) -> Result<(), sqlx::Error> {
        for fill in fills {
            sqlx::query(
                r#"
                INSERT INTO bot_fills (id, bot_id, order_id, price, qty, fee, timestamp)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (id) DO NOTHING
                "#,
            )
            .bind(Uuid::new_v4())
            .bind(bot_id)
            .bind(&fill.order_id)
            .bind(fill.price)
            .bind(fill.qty)
            .bind(fill.commission)
            .bind(to_ts(fill.timestamp))
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }

    pub async fn list_bot_orders(
        &self,
        bot_id: Uuid,
        limit: i64,
    ) -> Result<Vec<BotOrderRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, side, order_type, qty, price, status, filled_qty, avg_fill_price, created_at
            FROM bot_orders
            WHERE bot_id = $1
            ORDER BY created_at DESC
            LIMIT $2
            "#,
        )
        .bind(bot_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_order).collect()
    }

    pub async fn get_bot_order_by_order_id(
        &self,
        bot_id: Uuid,
        order_id: &str,
    ) -> Result<Option<BotOrderRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, side, order_type, qty, price, status, filled_qty, avg_fill_price, created_at
            FROM bot_orders
            WHERE bot_id = $1 AND order_id = $2
            LIMIT 1
            "#,
        )
        .bind(bot_id)
        .bind(order_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_order).transpose()?)
    }

    pub async fn list_bot_fills(
        &self,
        bot_id: Uuid,
        limit: i64,
    ) -> Result<Vec<BotFillRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, price, qty, fee, timestamp
            FROM bot_fills
            WHERE bot_id = $1
            ORDER BY timestamp DESC
            LIMIT $2
            "#,
        )
        .bind(bot_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_fill).collect()
    }

    pub async fn insert_log(
        &self,
        bot_id: Uuid,
        run_id: Option<Uuid>,
        level: &str,
        message: &str,
        context: Value,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO bot_logs (id, bot_id, run_id, level, message, context, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, NOW())
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(bot_id)
        .bind(run_id)
        .bind(level)
        .bind(message)
        .bind(context)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn list_logs(
        &self,
        bot_id: Uuid,
        limit: i64,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<BotLogRecord>, sqlx::Error> {
        let limit = limit.clamp(1, 500);
        let rows = if let Some(before) = before {
            sqlx::query(
                r#"
                SELECT id, bot_id, run_id, level, message, context, created_at
                FROM bot_logs
                WHERE bot_id = $1 AND created_at < $2
                ORDER BY created_at DESC
                LIMIT $3
                "#,
            )
            .bind(bot_id)
            .bind(before)
            .bind(limit)
            .fetch_all(&self.pool)
            .await?
        } else {
            sqlx::query(
                r#"
                SELECT id, bot_id, run_id, level, message, context, created_at
                FROM bot_logs
                WHERE bot_id = $1
                ORDER BY created_at DESC
                LIMIT $2
                "#,
            )
            .bind(bot_id)
            .bind(limit)
            .fetch_all(&self.pool)
            .await?
        };

        rows.into_iter().map(row_to_log).collect()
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

fn row_to_run(row: sqlx::postgres::PgRow) -> Result<BotRunRecord, sqlx::Error> {
    Ok(BotRunRecord {
        id: row.get("id"),
        bot_id: row.get("bot_id"),
        status: row.get("status"),
        started_at: row.get("started_at"),
        stopped_at: row.get("stopped_at"),
        reason: row.get("reason"),
        stats: row.get("stats"),
    })
}

fn row_to_order(row: sqlx::postgres::PgRow) -> Result<BotOrderRecord, sqlx::Error> {
    Ok(BotOrderRecord {
        id: row.get("id"),
        bot_id: row.get("bot_id"),
        order_id: row.get("order_id"),
        side: row.get("side"),
        order_type: row.get("order_type"),
        qty: row.get("qty"),
        price: row.get("price"),
        status: row.get("status"),
        filled_qty: row.get("filled_qty"),
        avg_fill_price: row.get("avg_fill_price"),
        created_at: row.get("created_at"),
    })
}

fn row_to_fill(row: sqlx::postgres::PgRow) -> Result<BotFillRecord, sqlx::Error> {
    Ok(BotFillRecord {
        id: row.get("id"),
        bot_id: row.get("bot_id"),
        order_id: row.get("order_id"),
        price: row.get("price"),
        qty: row.get("qty"),
        fee: row.get("fee"),
        timestamp: row.get("timestamp"),
    })
}

fn row_to_log(row: sqlx::postgres::PgRow) -> Result<BotLogRecord, sqlx::Error> {
    Ok(BotLogRecord {
        id: row.get("id"),
        bot_id: row.get("bot_id"),
        run_id: row.get("run_id"),
        level: row.get("level"),
        message: row.get("message"),
        context: row.get("context"),
        created_at: row.get("created_at"),
    })
}

fn to_ts(value_ms: i64) -> chrono::DateTime<Utc> {
    Utc.timestamp_millis_opt(value_ms)
        .single()
        .unwrap_or_else(Utc::now)
}
