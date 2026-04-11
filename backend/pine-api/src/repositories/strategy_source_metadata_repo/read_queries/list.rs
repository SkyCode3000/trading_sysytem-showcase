use super::super::row_mapping::row_to_summary;
use super::super::{StrategySourceMetadataRepository, StrategySourceMetadataSummary};
use chrono::{DateTime, Utc};
use uuid::Uuid;

impl StrategySourceMetadataRepository {
    pub async fn list_owned_by_provider(
        &self,
        owner_id: Uuid,
        provider: &str,
    ) -> Result<Vec<StrategySourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(include_str!("sql/list_owned_by_provider.sql"))
            .bind(owner_id)
            .bind(provider)
            .fetch_all(&self.pool)
            .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }

    pub async fn list_owned_by_provider_updated_since(
        &self,
        owner_id: Uuid,
        provider: &str,
        updated_after: DateTime<Utc>,
    ) -> Result<Vec<StrategySourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(include_str!("sql/list_owned_by_provider_updated_since.sql"))
            .bind(owner_id)
            .bind(provider)
            .bind(updated_after)
            .fetch_all(&self.pool)
            .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }
}
