use sqlx::postgres::PgPool;

mod read_queries;
mod row_mapping;
mod types;
mod write_queries;

pub use types::{
    ProviderImportIdentity, ScriptSourceMetadataSummary, ScriptSourceMetadataUpsertRequest,
};

pub struct ScriptSourceMetadataRepository {
    pool: PgPool,
}

impl ScriptSourceMetadataRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}
