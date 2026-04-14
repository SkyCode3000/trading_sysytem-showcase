use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use sqlx::Row;
use uuid::Uuid;

mod compile_status;
mod debug_artifacts;
mod debug_dimensions;
mod records;
mod restart_candidates;
mod table_parity;

pub use records::{
    RestartCompileCandidate, ScriptEngineStatusUpsertRequest,
    StrategyEngineDebugArtifactsUpsertRequest, StrategyEngineDebugDimensionsUpsertRequest,
    StrategyEngineTableParityUpsertRequest,
};

pub struct ScriptEngineStatusRepository {
    pub(super) pool: PgPool,
}

impl ScriptEngineStatusRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}
