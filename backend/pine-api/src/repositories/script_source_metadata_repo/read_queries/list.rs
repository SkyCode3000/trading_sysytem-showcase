use super::super::row_mapping::row_to_summary;
use super::super::{ScriptSourceMetadataRepository, ScriptSourceMetadataSummary};
use chrono::{DateTime, Utc};
use uuid::Uuid;

impl ScriptSourceMetadataRepository {
    pub async fn list_owned_by_provider(
        &self,
        owner_id: Uuid,
        provider: &str,
    ) -> Result<Vec<ScriptSourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(include_str!("sql/list_owned_by_provider.sql"))
            .bind(owner_id)
            .bind(provider)
            .bind(Option::<&str>::None)
            .fetch_all(&self.pool)
            .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }

    pub async fn list_library_by_provider_and_kind(
        &self,
        provider: &str,
        kind: &str,
    ) -> Result<Vec<ScriptSourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(include_str!("sql/list_owned_by_provider.sql"))
            .bind(Option::<Uuid>::None)
            .bind(provider)
            .bind(Some(kind))
            .fetch_all(&self.pool)
            .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }

    pub async fn list_owned_by_provider_updated_since(
        &self,
        owner_id: Uuid,
        provider: &str,
        updated_after: DateTime<Utc>,
    ) -> Result<Vec<ScriptSourceMetadataSummary>, sqlx::Error> {
        let rows = sqlx::query(include_str!("sql/list_owned_by_provider_updated_since.sql"))
            .bind(owner_id)
            .bind(provider)
            .bind(updated_after)
            .fetch_all(&self.pool)
            .await?;

        Ok(rows.into_iter().map(row_to_summary).collect())
    }
}
