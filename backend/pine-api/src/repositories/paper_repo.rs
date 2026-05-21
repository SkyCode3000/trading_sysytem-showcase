//! Paper trade persistence

use chrono::{TimeZone, Utc};
use sqlx::postgres::PgPool;
use uuid::Uuid;

use crate::paper_trade::{PaperAccount, PaperFill, PaperOrder, PaperPosition};

pub struct PaperRepository {
    pool: PgPool,
}

impl PaperRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn upsert_account(
        &self,
        user_id: Uuid,
        account: &PaperAccount,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO paper_accounts (user_id, currency, balance, equity, updated_at)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (user_id, currency)
            DO UPDATE SET balance = EXCLUDED.balance,
                          equity = EXCLUDED.equity,
                          updated_at = EXCLUDED.updated_at
            "#,
        )
        .bind(user_id)
        .bind(&account.currency)
        .bind(account.balance)
        .bind(account.equity)
        .bind(to_ts(account.updated_at))
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn upsert_positions(
        &self,
        user_id: Uuid,
        positions: &[PaperPosition],
    ) -> Result<(), sqlx::Error> {
        for position in positions {
            sqlx::query(
                r#"
                INSERT INTO paper_positions (user_id, symbol, qty, avg_price, realized_pnl, unrealized_pnl, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (user_id, symbol)
                DO UPDATE SET qty = EXCLUDED.qty,
                              avg_price = EXCLUDED.avg_price,
                              realized_pnl = EXCLUDED.realized_pnl,
                              unrealized_pnl = EXCLUDED.unrealized_pnl,
                              updated_at = EXCLUDED.updated_at
                "#,
            )
            .bind(user_id)
            .bind(&position.symbol)
            .bind(position.qty)
            .bind(position.avg_price)
            .bind(position.realized_pnl)
            .bind(position.unrealized_pnl)
            .bind(to_ts(position.updated_at))
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }

    pub async fn upsert_orders(
        &self,
        user_id: Uuid,
        orders: &[PaperOrder],
    ) -> Result<(), sqlx::Error> {
        for order in orders {
            sqlx::query(
                r#"
                INSERT INTO paper_orders
                  (user_id, order_id, symbol, side, order_type, status, time_in_force,
                   qty, price, stop_price, filled_qty, avg_fill_price,
                   maker_fee_bps, taker_fee_bps, slippage_bps, rejection_reason, updated_at, created_at)
                VALUES
                  ($1, $2, $3, $4, $5, $6, $7,
                   $8, $9, $10, $11, $12,
                   $13, $14, $15, $16, $17, $18)
                ON CONFLICT (user_id, order_id)
                DO UPDATE SET status = EXCLUDED.status,
                              rejection_reason = EXCLUDED.rejection_reason,
                              filled_qty = EXCLUDED.filled_qty,
                              avg_fill_price = EXCLUDED.avg_fill_price,
                              updated_at = EXCLUDED.updated_at
                "#,
            )
            .bind(user_id)
            .bind(&order.id)
            .bind(&order.symbol)
            .bind(format!("{:?}", order.side).to_lowercase())
            .bind(format!("{:?}", order.order_type).to_lowercase())
            .bind(format!("{:?}", order.status).to_lowercase())
            .bind(format!("{:?}", order.time_in_force).to_lowercase())
            .bind(order.qty)
            .bind(order.price)
            .bind(order.stop_price)
            .bind(order.filled_qty)
            .bind(order.avg_fill_price)
            .bind(order.maker_fee_bps)
            .bind(order.taker_fee_bps)
            .bind(order.slippage_bps)
            .bind(order.rejection_reason.as_deref())
            .bind(to_ts(order.updated_at))
            .bind(to_ts(order.created_at))
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }

    pub async fn insert_fills(
        &self,
        user_id: Uuid,
        fills: &[PaperFill],
    ) -> Result<(), sqlx::Error> {
        for fill in fills {
            sqlx::query(
                r#"
                INSERT INTO paper_fills (id, user_id, symbol, order_id, qty, price, commission, timestamp)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                ON CONFLICT (id) DO NOTHING
                "#,
            )
            .bind(Uuid::new_v4())
            .bind(user_id)
            .bind(&fill.symbol)
            .bind(&fill.order_id)
            .bind(fill.qty)
            .bind(fill.price)
            .bind(fill.commission)
            .bind(to_ts(fill.timestamp))
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }
}

fn to_ts(value_ms: i64) -> chrono::DateTime<Utc> {
    Utc.timestamp_millis_opt(value_ms)
        .single()
        .unwrap_or_else(Utc::now)
}
