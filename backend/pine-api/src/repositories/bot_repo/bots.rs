use super::rows::row_to_bot;
use super::*;

impl BotRepository {
    pub async fn create(
        &self,
        owner_id: Uuid,
        script_id: Option<Uuid>,
        symbol: &str,
        timeframe: &str,
        mode: &str,
        config: Value,
    ) -> Result<BotRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        sqlx::query(
            r#"
            INSERT INTO bots (id, owner_id, script_id, status, symbol, timeframe, mode, config, created_at, updated_at)
            VALUES ($1, $2, $3, 'stopped', $4, $5, $6, $7, $8, $8)
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .bind(script_id)
        .bind(symbol)
        .bind(timeframe)
        .bind(mode)
        .bind(config.clone())
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(BotRecord {
            id,
            owner_id,
            script_id,
            status: "stopped".to_string(),
            symbol: symbol.to_string(),
            timeframe: timeframe.to_string(),
            mode: mode.to_string(),
            config,
            created_at: now,
            updated_at: now,
        })
    }

    pub async fn list_owned(&self, owner_id: Uuid) -> Result<Vec<BotRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, owner_id, script_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE owner_id = $1
            ORDER BY updated_at DESC
            "#,
        )
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_bot).collect()
    }

    pub async fn list_owned_limited(
        &self,
        owner_id: Uuid,
        limit: i64,
    ) -> Result<Vec<BotRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, owner_id, script_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE owner_id = $1
            ORDER BY updated_at DESC
            LIMIT $2
            "#,
        )
        .bind(owner_id)
        .bind(limit.clamp(1, 50))
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_bot).collect()
    }

    pub async fn list_owned_by_script(
        &self,
        owner_id: Uuid,
        script_id: Uuid,
    ) -> Result<Vec<BotRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, owner_id, script_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE owner_id = $1 AND script_id = $2
            ORDER BY updated_at DESC
            "#,
        )
        .bind(owner_id)
        .bind(script_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_bot).collect()
    }

    pub async fn list_restart_candidates(&self) -> Result<Vec<BotRecord>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT id, owner_id, script_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE status IN ('starting', 'running')
            ORDER BY updated_at ASC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_bot).collect()
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<BotRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, owner_id, script_id, status, symbol, timeframe, mode, config, created_at, updated_at
            FROM bots
            WHERE id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_bot).transpose()?)
    }

    pub async fn delete_owned(&self, id: Uuid, owner_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM bots
            WHERE id = $1 AND owner_id = $2
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }

    pub async fn update_status(
        &self,
        id: Uuid,
        owner_id: Uuid,
        status: &str,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            UPDATE bots
            SET status = $3, updated_at = $4
            WHERE id = $1 AND owner_id = $2
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .bind(status)
        .bind(now)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
