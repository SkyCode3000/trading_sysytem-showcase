use super::rows::{row_to_fill, row_to_order, to_ts};
use super::*;

impl BotRepository {
    pub async fn upsert_bot_order(
        &self,
        bot_id: Uuid,
        order_id: Option<&str>,
        side: &str,
        order_type: &str,
        qty: f64,
        price: Option<f64>,
        stop_price: Option<f64>,
        status: &str,
        rejection_reason: Option<&str>,
        filled_qty: f64,
        avg_fill_price: Option<f64>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            INSERT INTO bot_orders
              (id, bot_id, order_id, side, order_type, qty, price, stop_price, status, rejection_reason, filled_qty, avg_fill_price, created_at)
            VALUES
              ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            ON CONFLICT (bot_id, order_id)
            DO UPDATE SET status = EXCLUDED.status,
                          rejection_reason = EXCLUDED.rejection_reason,
                          price = EXCLUDED.price,
                          stop_price = EXCLUDED.stop_price,
                          qty = EXCLUDED.qty,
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
        .bind(stop_price)
        .bind(status)
        .bind(rejection_reason)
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
        since: Option<DateTime<Utc>>,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<BotOrderRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, side, order_type, qty, price, stop_price, status, rejection_reason, filled_qty, avg_fill_price, created_at
            FROM bot_orders
            WHERE bot_id = $1
              AND ($2::timestamptz IS NULL OR created_at >= $2)
              AND ($3::timestamptz IS NULL OR created_at < $3)
            ORDER BY created_at DESC
            LIMIT $4
            "#,
        )
        .bind(bot_id)
        .bind(since)
        .bind(before)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_order).collect()
    }

    pub async fn mark_active_bot_orders_canceled(&self, bot_id: Uuid) -> Result<u64, sqlx::Error> {
        let result = sqlx::query(
            r#"
            UPDATE bot_orders
            SET status = 'canceled',
                rejection_reason = NULL
            WHERE bot_id = $1
              AND LOWER(REPLACE(status, '_', '')) IN ('new', 'partiallyfilled')
            "#,
        )
        .bind(bot_id)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected())
    }

    pub async fn get_bot_order_by_order_id(
        &self,
        bot_id: Uuid,
        order_id: &str,
    ) -> Result<Option<BotOrderRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, side, order_type, qty, price, stop_price, status, rejection_reason, filled_qty, avg_fill_price, created_at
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

    pub async fn list_bot_orders_by_order_ids(
        &self,
        bot_id: Uuid,
        order_ids: &[String],
    ) -> Result<Vec<BotOrderRecord>, sqlx::Error> {
        if order_ids.is_empty() {
            return Ok(Vec::new());
        }
        let rows = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, side, order_type, qty, price, stop_price, status, rejection_reason, filled_qty, avg_fill_price, created_at
            FROM bot_orders
            WHERE bot_id = $1 AND order_id = ANY($2)
            "#,
        )
        .bind(bot_id)
        .bind(order_ids)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_order).collect()
    }

    pub async fn list_bot_fills(
        &self,
        bot_id: Uuid,
        limit: i64,
        since: Option<DateTime<Utc>>,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<BotFillRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, price, qty, fee, timestamp
            FROM bot_fills
            WHERE bot_id = $1
              AND ($2::timestamptz IS NULL OR timestamp >= $2)
              AND ($3::timestamptz IS NULL OR timestamp < $3)
            ORDER BY timestamp DESC
            LIMIT $4
            "#,
        )
        .bind(bot_id)
        .bind(since)
        .bind(before)
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_fill).collect()
    }

    pub async fn count_bot_fills(
        &self,
        bot_id: Uuid,
        since: Option<DateTime<Utc>>,
    ) -> Result<i64, sqlx::Error> {
        let row: (i64,) = sqlx::query_as(
            r#"
            SELECT COUNT(*)::bigint
            FROM bot_fills
            WHERE bot_id = $1
              AND ($2::timestamptz IS NULL OR timestamp >= $2)
            "#,
        )
        .bind(bot_id)
        .bind(since)
        .fetch_one(&self.pool)
        .await?;
        Ok(row.0)
    }

    pub async fn list_bot_fills_page(
        &self,
        bot_id: Uuid,
        limit: i64,
        offset: i64,
        since: Option<DateTime<Utc>>,
    ) -> Result<Vec<BotFillRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, bot_id, order_id, price, qty, fee, timestamp
            FROM bot_fills
            WHERE bot_id = $1
              AND ($2::timestamptz IS NULL OR timestamp >= $2)
            ORDER BY timestamp DESC
            LIMIT $3 OFFSET $4
            "#,
        )
        .bind(bot_id)
        .bind(since)
        .bind(limit)
        .bind(offset.max(0))
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_fill).collect()
    }
}
