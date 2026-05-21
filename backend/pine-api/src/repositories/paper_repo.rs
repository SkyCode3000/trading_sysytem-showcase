//! Paper trade persistence

use chrono::{TimeZone, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use sqlx::Row;
use uuid::Uuid;

use crate::paper_trade::{
    PaperAccount, PaperFill, PaperMarketReplayGap, PaperMarketStreamEvent, PaperMarketStreamKind,
    PaperOrder, PaperPosition,
};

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
            INSERT INTO paper_accounts
              (user_id, currency, mode, margin_mode, leverage, maintenance_margin_rate,
               balance, equity, used_margin, maintenance_margin, available_balance, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            ON CONFLICT (user_id, currency)
            DO UPDATE SET mode = EXCLUDED.mode,
                          margin_mode = EXCLUDED.margin_mode,
                          leverage = EXCLUDED.leverage,
                          maintenance_margin_rate = EXCLUDED.maintenance_margin_rate,
                          balance = EXCLUDED.balance,
                          equity = EXCLUDED.equity,
                          used_margin = EXCLUDED.used_margin,
                          maintenance_margin = EXCLUDED.maintenance_margin,
                          available_balance = EXCLUDED.available_balance,
                          updated_at = EXCLUDED.updated_at
            "#,
        )
        .bind(user_id)
        .bind(&account.currency)
        .bind(format!("{:?}", account.mode).to_lowercase())
        .bind(format!("{:?}", account.margin_mode).to_lowercase())
        .bind(account.leverage)
        .bind(account.maintenance_margin_rate)
        .bind(account.balance)
        .bind(account.equity)
        .bind(account.used_margin)
        .bind(account.maintenance_margin)
        .bind(account.available_balance)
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
                INSERT INTO paper_positions
                  (user_id, symbol, mode, margin_mode, leverage, qty, avg_price,
                   realized_pnl, unrealized_pnl, initial_margin, maintenance_margin,
                   liquidation_price, funding_paid, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
                ON CONFLICT (user_id, symbol)
                DO UPDATE SET mode = EXCLUDED.mode,
                              margin_mode = EXCLUDED.margin_mode,
                              leverage = EXCLUDED.leverage,
                              qty = EXCLUDED.qty,
                              avg_price = EXCLUDED.avg_price,
                              realized_pnl = EXCLUDED.realized_pnl,
                              unrealized_pnl = EXCLUDED.unrealized_pnl,
                              initial_margin = EXCLUDED.initial_margin,
                              maintenance_margin = EXCLUDED.maintenance_margin,
                              liquidation_price = EXCLUDED.liquidation_price,
                              funding_paid = EXCLUDED.funding_paid,
                              updated_at = EXCLUDED.updated_at
                "#,
            )
            .bind(user_id)
            .bind(&position.symbol)
            .bind(format!("{:?}", position.mode).to_lowercase())
            .bind(format!("{:?}", position.margin_mode).to_lowercase())
            .bind(position.leverage)
            .bind(position.qty)
            .bind(position.avg_price)
            .bind(position.realized_pnl)
            .bind(position.unrealized_pnl)
            .bind(position.initial_margin)
            .bind(position.maintenance_margin)
            .bind(position.liquidation_price)
            .bind(position.funding_paid)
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
                   post_only, reduce_only, qty, price, stop_price, filled_qty, avg_fill_price,
                   maker_fee_bps, taker_fee_bps, slippage_bps, rejection_reason, updated_at, created_at)
                VALUES
                  ($1, $2, $3, $4, $5, $6, $7,
                   $8, $9, $10, $11, $12, $13, $14,
                   $15, $16, $17, $18, $19, $20)
                ON CONFLICT (user_id, order_id)
                DO UPDATE SET status = EXCLUDED.status,
                              post_only = EXCLUDED.post_only,
                              reduce_only = EXCLUDED.reduce_only,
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
            .bind(order.post_only)
            .bind(order.reduce_only)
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

    pub async fn insert_market_stream_events(
        &self,
        user_id: Uuid,
        events: &[PaperMarketStreamEvent],
    ) -> Result<(), sqlx::Error> {
        for event in events {
            let book = event
                .book
                .as_ref()
                .and_then(|book| serde_json::to_value(book).ok());
            sqlx::query(
                r#"
                INSERT INTO paper_market_stream_events
                  (user_id, symbol, sequence, previous_sequence, kind, price, volume,
                   high, low, close, book, timestamp)
                VALUES
                  ($1, $2, $3, $4, $5, $6, $7,
                   $8, $9, $10, $11, $12)
                ON CONFLICT (user_id, symbol, sequence)
                DO UPDATE SET previous_sequence = EXCLUDED.previous_sequence,
                              kind = EXCLUDED.kind,
                              price = EXCLUDED.price,
                              volume = EXCLUDED.volume,
                              high = EXCLUDED.high,
                              low = EXCLUDED.low,
                              close = EXCLUDED.close,
                              book = EXCLUDED.book,
                              timestamp = EXCLUDED.timestamp
                "#,
            )
            .bind(user_id)
            .bind(&event.symbol)
            .bind(sequence_to_i64(event.sequence))
            .bind(event.previous_sequence.map(sequence_to_i64))
            .bind(market_stream_kind_to_db(event.kind))
            .bind(event.price)
            .bind(event.volume)
            .bind(event.high)
            .bind(event.low)
            .bind(event.close)
            .bind(book)
            .bind(to_ts(event.timestamp))
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }

    pub async fn list_market_stream_events(
        &self,
        user_id: Uuid,
        symbol: Option<&str>,
    ) -> Result<Vec<PaperMarketStreamEvent>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT symbol, sequence, previous_sequence, kind, price, volume,
                   high, low, close, book, timestamp
            FROM paper_market_stream_events
            WHERE user_id = $1 AND ($2::TEXT IS NULL OR symbol = $2)
            ORDER BY symbol ASC, sequence ASC
            "#,
        )
        .bind(user_id)
        .bind(symbol)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter()
            .map(|row| {
                let kind: String = row.try_get("kind")?;
                let book: Option<Value> = row.try_get("book")?;
                let timestamp: chrono::DateTime<Utc> = row.try_get("timestamp")?;
                Ok(PaperMarketStreamEvent {
                    symbol: row.try_get("symbol")?,
                    sequence: i64_to_sequence(row.try_get("sequence")?),
                    previous_sequence: row
                        .try_get::<Option<i64>, _>("previous_sequence")?
                        .map(i64_to_sequence),
                    timestamp: timestamp.timestamp_millis(),
                    kind: market_stream_kind_from_db(&kind),
                    price: row.try_get("price")?,
                    volume: row.try_get("volume")?,
                    high: row.try_get("high")?,
                    low: row.try_get("low")?,
                    close: row.try_get("close")?,
                    book: book.and_then(|value| {
                        if value.is_null() {
                            None
                        } else {
                            serde_json::from_value(value).ok()
                        }
                    }),
                })
            })
            .collect()
    }

    pub async fn insert_market_replay_gaps(
        &self,
        user_id: Uuid,
        gaps: &[PaperMarketReplayGap],
    ) -> Result<(), sqlx::Error> {
        for gap in gaps {
            sqlx::query(
                r#"
                INSERT INTO paper_market_replay_gaps
                  (user_id, symbol, expected_sequence, actual_sequence,
                   previous_sequence, timestamp, reason)
                VALUES
                  ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (user_id, symbol, actual_sequence, reason)
                DO UPDATE SET expected_sequence = EXCLUDED.expected_sequence,
                              previous_sequence = EXCLUDED.previous_sequence,
                              timestamp = EXCLUDED.timestamp
                "#,
            )
            .bind(user_id)
            .bind(&gap.symbol)
            .bind(sequence_to_i64(gap.expected_sequence))
            .bind(sequence_to_i64(gap.actual_sequence))
            .bind(gap.previous_sequence.map(sequence_to_i64))
            .bind(to_ts(gap.timestamp))
            .bind(&gap.reason)
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }

    pub async fn list_market_replay_gaps(
        &self,
        user_id: Uuid,
        symbol: Option<&str>,
    ) -> Result<Vec<PaperMarketReplayGap>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT symbol, expected_sequence, actual_sequence, previous_sequence, timestamp, reason
            FROM paper_market_replay_gaps
            WHERE user_id = $1 AND ($2::TEXT IS NULL OR symbol = $2)
            ORDER BY symbol ASC, actual_sequence ASC, reason ASC
            "#,
        )
        .bind(user_id)
        .bind(symbol)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter()
            .map(|row| {
                let timestamp: chrono::DateTime<Utc> = row.try_get("timestamp")?;
                Ok(PaperMarketReplayGap {
                    symbol: row.try_get("symbol")?,
                    expected_sequence: i64_to_sequence(row.try_get("expected_sequence")?),
                    actual_sequence: i64_to_sequence(row.try_get("actual_sequence")?),
                    previous_sequence: row
                        .try_get::<Option<i64>, _>("previous_sequence")?
                        .map(i64_to_sequence),
                    timestamp: timestamp.timestamp_millis(),
                    reason: row.try_get("reason")?,
                })
            })
            .collect()
    }
}

fn to_ts(value_ms: i64) -> chrono::DateTime<Utc> {
    Utc.timestamp_millis_opt(value_ms)
        .single()
        .unwrap_or_else(Utc::now)
}

fn sequence_to_i64(value: u64) -> i64 {
    value.min(i64::MAX as u64) as i64
}

fn i64_to_sequence(value: i64) -> u64 {
    u64::try_from(value).unwrap_or(0)
}

fn market_stream_kind_to_db(kind: PaperMarketStreamKind) -> &'static str {
    match kind {
        PaperMarketStreamKind::Snapshot => "snapshot",
        PaperMarketStreamKind::Delta => "delta",
        PaperMarketStreamKind::Trade => "trade",
        PaperMarketStreamKind::Bar => "bar",
    }
}

fn market_stream_kind_from_db(value: &str) -> PaperMarketStreamKind {
    match value {
        "snapshot" => PaperMarketStreamKind::Snapshot,
        "delta" => PaperMarketStreamKind::Delta,
        "bar" => PaperMarketStreamKind::Bar,
        _ => PaperMarketStreamKind::Trade,
    }
}
