//! Bot repository.

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

mod bots;
mod logs;
mod orders;
mod records;
mod rows;
mod runs;

pub use records::{BotFillRecord, BotLogRecord, BotOrderRecord, BotRecord, BotRunRecord};

pub struct BotRepository {
    pool: PgPool,
}

impl BotRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}
