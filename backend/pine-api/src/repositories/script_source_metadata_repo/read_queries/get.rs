use super::super::row_mapping::row_to_summary;
use super::super::{ScriptSourceMetadataRepository, ScriptSourceMetadataSummary};
use uuid::Uuid;

impl ScriptSourceMetadataRepository {
    pub async fn get_owned_by_script(
        &self,
        owner_id: Uuid,
        script_id: Uuid,
        provider: &str,
    ) -> Result<Option<ScriptSourceMetadataSummary>, sqlx::Error> {
        let row = sqlx::query(include_str!("sql/get_owned_by_script.sql"))
            .bind(owner_id)
            .bind(script_id)
            .bind(provider)
            .fetch_optional(&self.pool)
            .await?;

        Ok(row.map(row_to_summary))
    }
}
