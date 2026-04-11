use super::*;

impl StrategyEngineStatusRepository {
    pub async fn list_restart_compile_candidates(
        &self,
    ) -> Result<Vec<RestartCompileCandidate>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT es.strategy_id, s.owner_id
            FROM strategy_engine_status es
            JOIN strategies s ON s.id = es.strategy_id
            WHERE es.last_status IN ('queued', 'running')
            ORDER BY es.updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| RestartCompileCandidate {
                strategy_id: row.get("strategy_id"),
                owner_id: row.get("owner_id"),
            })
            .collect())
    }
}
