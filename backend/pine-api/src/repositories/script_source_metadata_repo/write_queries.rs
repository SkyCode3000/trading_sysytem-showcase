use super::*;
use sqlx::Row;
use uuid::Uuid;

impl ScriptSourceMetadataRepository {
    pub async fn find_owned_script_id_by_provider_external_id(
        &self,
        owner_id: Uuid,
        provider: &str,
        external_id: &str,
    ) -> Result<Option<Uuid>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT s.id
            FROM script_source_metadata m
            JOIN scripts s ON s.id = m.script_id
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
              AND m.provider = $2
              AND m.external_id = $3
            LIMIT 1
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .bind(external_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| row.get("id")))
    }

    pub async fn find_owned_script_id_by_provider_external_identity(
        &self,
        owner_id: Uuid,
        provider: &str,
        external_id: &str,
        script_type: &str,
        version_maj: i32,
    ) -> Result<Option<Uuid>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT s.id
            FROM script_source_metadata m
            JOIN scripts s ON s.id = m.script_id
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
              AND m.provider = $2
              AND m.external_id = $3
              AND lower(coalesce(m.script_type, '')) = lower($4)
              AND m.version_maj = $5
            ORDER BY m.updated_at DESC
            LIMIT 1
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .bind(external_id)
        .bind(script_type)
        .bind(version_maj)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| row.get("id")))
    }

    pub async fn list_owned_import_identities_by_provider(
        &self,
        owner_id: Uuid,
        provider: &str,
    ) -> Result<Vec<ProviderImportIdentity>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT m.external_id, m.script_type, m.version_maj
            FROM script_source_metadata m
            JOIN scripts s ON s.id = m.script_id
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
              AND m.provider = $2
            "#,
        )
        .bind(owner_id)
        .bind(provider)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| ProviderImportIdentity {
                external_id: row.get("external_id"),
                script_type: row.get("script_type"),
                version_maj: row.get("version_maj"),
            })
            .collect())
    }

    pub async fn upsert(&self, req: ScriptSourceMetadataUpsertRequest) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO script_source_metadata (
                script_id,
                provider,
                remote_name,
                external_id,
                detail_url,
                chart_url,
                preview_image_url,
                script_id_part,
                version_maj,
                script_type,
                author_username,
                description,
                likes_count,
                comments_count,
                views_count,
                downloads_count,
                source_access,
                source_created_at,
                source_updated_at,
                search_payload,
                detail_payload,
                source_payload,
                created_at,
                updated_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, now(), now()
            )
            ON CONFLICT (script_id) DO UPDATE SET
                provider = EXCLUDED.provider,
                remote_name = EXCLUDED.remote_name,
                external_id = EXCLUDED.external_id,
                detail_url = EXCLUDED.detail_url,
                chart_url = EXCLUDED.chart_url,
                preview_image_url = EXCLUDED.preview_image_url,
                script_id_part = EXCLUDED.script_id_part,
                version_maj = EXCLUDED.version_maj,
                script_type = EXCLUDED.script_type,
                author_username = EXCLUDED.author_username,
                description = EXCLUDED.description,
                likes_count = EXCLUDED.likes_count,
                comments_count = EXCLUDED.comments_count,
                views_count = EXCLUDED.views_count,
                downloads_count = EXCLUDED.downloads_count,
                source_access = EXCLUDED.source_access,
                source_created_at = EXCLUDED.source_created_at,
                source_updated_at = EXCLUDED.source_updated_at,
                search_payload = EXCLUDED.search_payload,
                detail_payload = EXCLUDED.detail_payload,
                source_payload = EXCLUDED.source_payload,
                updated_at = now()
            "#,
        )
        .bind(req.script_id)
        .bind(req.provider)
        .bind(req.remote_name)
        .bind(req.external_id)
        .bind(req.detail_url)
        .bind(req.chart_url)
        .bind(req.preview_image_url)
        .bind(req.script_id_part)
        .bind(req.version_maj)
        .bind(req.script_type)
        .bind(req.author_username)
        .bind(req.description)
        .bind(req.likes_count)
        .bind(req.comments_count)
        .bind(req.views_count)
        .bind(req.downloads_count)
        .bind(req.source_access)
        .bind(req.source_created_at)
        .bind(req.source_updated_at)
        .bind(req.search_payload)
        .bind(req.detail_payload)
        .bind(req.source_payload)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
