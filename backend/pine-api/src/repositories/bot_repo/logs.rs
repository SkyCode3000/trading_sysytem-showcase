use super::rows::row_to_log;
use super::*;

impl BotRepository {
    pub async fn insert_log(
        &self,
        bot_id: Uuid,
        run_id: Option<Uuid>,
        level: &str,
        message: &str,
        context: Value,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO bot_logs (id, bot_id, run_id, level, message, context, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, NOW())
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(bot_id)
        .bind(run_id)
        .bind(level)
        .bind(message)
        .bind(context)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn list_logs(
        &self,
        bot_id: Uuid,
        limit: i64,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<BotLogRecord>, sqlx::Error> {
        let limit = limit.clamp(1, 500);
        let rows = if let Some(before) = before {
            sqlx::query(
                r#"
                SELECT id, bot_id, run_id, level, message, context, created_at
                FROM bot_logs
                WHERE bot_id = $1 AND created_at < $2
                ORDER BY created_at DESC
                LIMIT $3
                "#,
            )
            .bind(bot_id)
            .bind(before)
            .bind(limit)
            .fetch_all(&self.pool)
            .await?
        } else {
            sqlx::query(
                r#"
                SELECT id, bot_id, run_id, level, message, context, created_at
                FROM bot_logs
                WHERE bot_id = $1
                ORDER BY created_at DESC
                LIMIT $2
                "#,
            )
            .bind(bot_id)
            .bind(limit)
            .fetch_all(&self.pool)
            .await?
        };

        rows.into_iter().map(row_to_log).collect()
    }
}
