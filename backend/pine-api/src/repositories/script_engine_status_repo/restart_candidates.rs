use super::*;

impl ScriptEngineStatusRepository {
    pub async fn list_restart_compile_candidates(
        &self,
    ) -> Result<Vec<RestartCompileCandidate>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT es.script_id, s.owner_id
            FROM script_engine_status es
            JOIN scripts s ON s.id = es.script_id
            WHERE es.last_status IN ('queued', 'running')
              AND s.deleted_at IS NULL
            ORDER BY es.updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| RestartCompileCandidate {
                script_id: row.get("script_id"),
                owner_id: row.get("owner_id"),
            })
            .collect())
    }
}
