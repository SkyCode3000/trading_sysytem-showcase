use super::*;

const POSTGRES_SAFE_BIND_LIMIT: usize = 60_000;
const OHLCV_BINDS_PER_ROW: usize = 8;
const TICK_BINDS_PER_ROW: usize = 5;

impl DataProvider {
    pub(super) async fn load_ohlcv_from_db(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Result<Option<Vec<Bar>>, sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(None),
        };
        let use_desc = limit.is_some() && (end_time.is_some() || start_time.is_none());
        let mut builder = QueryBuilder::new(
            "SELECT time, open, high, low, close, volume FROM ohlcv WHERE symbol = ",
        );
        builder.push_bind(symbol);
        builder.push(" AND timeframe = ");
        builder.push_bind(timeframe);
        if let Some(start) = start_time {
            builder.push(" AND time >= ");
            builder.push_bind(start);
        }
        if let Some(end) = end_time {
            builder.push(" AND time <= ");
            builder.push_bind(end);
        }
        if use_desc {
            builder.push(" ORDER BY time DESC");
        } else {
            builder.push(" ORDER BY time ASC");
        }
        if let Some(limit) = limit {
            builder.push(" LIMIT ");
            builder.push_bind(limit as i64);
        }

        let rows: Vec<OhlcvRow> = builder.build_query_as().fetch_all(pool).await?;
        if rows.is_empty() {
            return Ok(None);
        }
        let close_delta = timeframe_millis(timeframe);
        let mut bars: Vec<Bar> = rows
            .into_iter()
            .map(|row| Bar {
                time: row.time,
                open: row.open,
                high: row.high,
                low: row.low,
                close: row.close,
                close_time: close_delta.map(|delta| row.time.saturating_add(delta)),
                volume: row.volume,
            })
            .collect();
        if use_desc {
            bars.reverse();
        }
        Ok(Some(bars))
    }

    pub(super) async fn store_ohlcv_to_db(
        &self,
        symbol: &str,
        timeframe: &str,
        bars: &[Bar],
    ) -> Result<(), sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(()),
        };
        if bars.is_empty() {
            return Ok(());
        }
        for chunk in bars.chunks(max_bulk_rows(OHLCV_BINDS_PER_ROW)) {
            let mut builder = QueryBuilder::new(
                "INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume) ",
            );
            builder.push_values(chunk, |mut row, bar| {
                row.push_bind(symbol)
                    .push_bind(timeframe)
                    .push_bind(bar.time)
                    .push_bind(bar.open)
                    .push_bind(bar.high)
                    .push_bind(bar.low)
                    .push_bind(bar.close)
                    .push_bind(bar.volume);
            });
            builder.push(
                " ON CONFLICT (symbol, timeframe, time) DO UPDATE SET \
open = EXCLUDED.open, \
high = EXCLUDED.high, \
low = EXCLUDED.low, \
close = EXCLUDED.close, \
volume = EXCLUDED.volume",
            );
            builder.build().execute(pool).await?;
        }
        Ok(())
    }

    pub(super) async fn load_ticks_from_db(
        &self,
        symbol: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<usize>,
    ) -> Result<Option<Vec<AggTrade>>, sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(None),
        };
        let use_desc = limit.is_some() && (end_time.is_some() || start_time.is_none());
        let mut builder =
            QueryBuilder::new("SELECT agg_id, time, price, volume FROM ticks WHERE symbol = ");
        builder.push_bind(symbol);
        if let Some(start) = start_time {
            builder.push(" AND time >= ");
            builder.push_bind(start);
        }
        if let Some(end) = end_time {
            builder.push(" AND time <= ");
            builder.push_bind(end);
        }
        if use_desc {
            builder.push(" ORDER BY time DESC, agg_id DESC");
        } else {
            builder.push(" ORDER BY time ASC, agg_id ASC");
        }
        if let Some(limit) = limit {
            builder.push(" LIMIT ");
            builder.push_bind(limit as i64);
        }

        let rows: Vec<TickRow> = builder.build_query_as().fetch_all(pool).await?;
        if rows.is_empty() {
            return Ok(None);
        }
        let mut trades: Vec<AggTrade> = rows
            .into_iter()
            .map(|row| AggTrade {
                agg_id: row.agg_id,
                time: row.time,
                price: row.price,
                qty: row.volume,
            })
            .collect();
        if use_desc {
            trades.reverse();
        }
        if let Some(limit) = limit {
            if trades.len() < limit {
                return Ok(None);
            }
        }
        Ok(Some(trades))
    }

    pub(super) async fn store_ticks_to_db(
        &self,
        symbol: &str,
        trades: &[AggTrade],
    ) -> Result<(), sqlx::Error> {
        let pool = match self.db_pool() {
            Some(pool) => pool,
            None => return Ok(()),
        };
        if trades.is_empty() {
            return Ok(());
        }
        for chunk in trades.chunks(max_bulk_rows(TICK_BINDS_PER_ROW)) {
            let mut builder =
                QueryBuilder::new("INSERT INTO ticks (symbol, time, price, volume, agg_id) ");
            builder.push_values(chunk, |mut row, trade| {
                row.push_bind(symbol)
                    .push_bind(trade.time)
                    .push_bind(trade.price)
                    .push_bind(trade.qty)
                    .push_bind(trade.agg_id);
            });
            builder.push(" ON CONFLICT DO NOTHING");
            builder.build().execute(pool).await?;
        }
        Ok(())
    }
}

fn max_bulk_rows(binds_per_row: usize) -> usize {
    (POSTGRES_SAFE_BIND_LIMIT / binds_per_row.max(1)).max(1)
}
