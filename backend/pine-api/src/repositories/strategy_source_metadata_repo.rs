use sqlx::postgres::PgPool;

mod read_queries;
mod row_mapping;
mod types;
mod write_queries;

pub use types::{StrategySourceMetadataSummary, StrategySourceMetadataUpsertRequest};

pub struct StrategySourceMetadataRepository {
    pool: PgPool,
}

impl StrategySourceMetadataRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}
