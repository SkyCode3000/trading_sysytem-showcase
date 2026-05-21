use chrono::{TimeZone, Utc};
use sqlx::Row;

use super::*;

pub(super) fn row_to_bot(row: sqlx::postgres::PgRow) -> Result<BotRecord, sqlx::Error> {
    Ok(BotRecord {
        id: row.get("id"),
        owner_id: row.get("owner_id"),
        script_id: row.get("script_id"),
        status: row.get("status"),
        symbol: row.get("symbol"),
        timeframe: row.get("timeframe"),
        mode: row.get("mode"),
        config: row.get("config"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    })
}

pub(super) fn row_to_run(row: sqlx::postgres::PgRow) -> Result<BotRunRecord, sqlx::Error> {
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

pub(super) fn row_to_order(row: sqlx::postgres::PgRow) -> Result<BotOrderRecord, sqlx::Error> {
    Ok(BotOrderRecord {
        id: row.get("id"),
        bot_id: row.get("bot_id"),
        order_id: row.get("order_id"),
        side: row.get("side"),
        order_type: row.get("order_type"),
        qty: row.get("qty"),
        price: row.get("price"),
        stop_price: row.get("stop_price"),
        status: row.get("status"),
        rejection_reason: row.get("rejection_reason"),
        filled_qty: row.get("filled_qty"),
        avg_fill_price: row.get("avg_fill_price"),
        created_at: row.get("created_at"),
    })
}

pub(super) fn row_to_fill(row: sqlx::postgres::PgRow) -> Result<BotFillRecord, sqlx::Error> {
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

pub(super) fn row_to_log(row: sqlx::postgres::PgRow) -> Result<BotLogRecord, sqlx::Error> {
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

pub(super) fn to_ts(value_ms: i64) -> chrono::DateTime<Utc> {
    Utc.timestamp_millis_opt(value_ms)
        .single()
        .unwrap_or_else(Utc::now)
}
