use super::super::row_mapping::row_to_summary;
use super::super::{StrategySourceMetadataRepository, StrategySourceMetadataSummary};
use uuid::Uuid;

impl StrategySourceMetadataRepository {
    pub async fn get_owned_by_strategy(
        &self,
        owner_id: Uuid,
        strategy_id: Uuid,
        provider: &str,
    ) -> Result<Option<StrategySourceMetadataSummary>, sqlx::Error> {
        let row = sqlx::query(include_str!("sql/get_owned_by_strategy.sql"))
            .bind(owner_id)
            .bind(strategy_id)
            .bind(provider)
            .fetch_optional(&self.pool)
            .await?;

        Ok(row.map(row_to_summary))
    }
}
