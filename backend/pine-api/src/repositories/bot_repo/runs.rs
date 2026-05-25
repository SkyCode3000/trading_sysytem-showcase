use super::rows::row_to_run;
use super::*;

impl BotRepository {
    pub async fn create_run(
        &self,
        bot_id: Uuid,
        status: &str,
    ) -> Result<BotRunRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        let now = Utc::now();
        let stats = serde_json::json!({});
        sqlx::query(
            r#"
            INSERT INTO bot_runs (id, bot_id, status, started_at, stats)
            VALUES ($1, $2, $3, $4, $5)
            "#,
        )
        .bind(id)
        .bind(bot_id)
        .bind(status)
        .bind(now)
        .bind(stats.clone())
        .execute(&self.pool)
        .await?;

        Ok(BotRunRecord {
            id,
            bot_id,
            status: status.to_string(),
            started_at: now,
            stopped_at: None,
            reason: None,
            stats,
        })
    }

    pub async fn update_run_status(
        &self,
        run_id: Uuid,
        status: &str,
        reason: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        let now = Utc::now();
        sqlx::query(
            r#"
            UPDATE bot_runs
            SET status = $2,
                stopped_at = COALESCE(stopped_at, $3),
                reason = COALESCE($4, reason)
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(status)
        .bind(now)
        .bind(reason)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn update_run_stats(&self, run_id: Uuid, stats: Value) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            UPDATE bot_runs
            SET stats = $2
            WHERE id = $1
            "#,
        )
        .bind(run_id)
        .bind(stats)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn stop_active_runs(
        &self,
        bot_id: Uuid,
        status: &str,
        reason: Option<&str>,
    ) -> Result<u64, sqlx::Error> {
        let now = Utc::now();
        let result = sqlx::query(
            r#"
            UPDATE bot_runs
            SET status = $2,
                stopped_at = COALESCE(stopped_at, $3),
                reason = COALESCE($4, reason)
            WHERE bot_id = $1
              AND stopped_at IS NULL
            "#,
        )
        .bind(bot_id)
        .bind(status)
        .bind(now)
        .bind(reason)
        .execute(&self.pool)
        .await?;
        Ok(result.rows_affected())
    }

    pub async fn latest_run(&self, bot_id: Uuid) -> Result<Option<BotRunRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT id, bot_id, status, started_at, stopped_at, reason, stats
            FROM bot_runs
            WHERE bot_id = $1
            ORDER BY started_at DESC
            LIMIT 1
            "#,
        )
        .bind(bot_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_run).transpose()?)
    }

    pub async fn first_run_started_at(
        &self,
        bot_id: Uuid,
    ) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
        sqlx::query_scalar(
            r#"
            SELECT MIN(started_at)
            FROM bot_runs
            WHERE bot_id = $1
            "#,
        )
        .bind(bot_id)
        .fetch_one(&self.pool)
        .await
    }
}
