use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct OptimizerGridPresetRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub strategy_id: Uuid,
    pub name: String,
    pub param_overrides: Value,
    pub scope: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub struct OptimizerGridPresetRepository {
    pool: PgPool,
}

impl OptimizerGridPresetRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_for_strategy(
        &self,
        user_id: Uuid,
        strategy_id: Uuid,
    ) -> Result<Vec<OptimizerGridPresetRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerGridPresetRecord>(
            r#"
            SELECT id, user_id, strategy_id, name, param_overrides, scope, created_at, updated_at
            FROM optimizer_grid_presets
            WHERE user_id = $1 AND strategy_id = $2
            ORDER BY updated_at DESC, created_at DESC
            "#,
        )
        .bind(user_id)
        .bind(strategy_id)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn get_owned(
        &self,
        user_id: Uuid,
        preset_id: Uuid,
    ) -> Result<Option<OptimizerGridPresetRecord>, sqlx::Error> {
        sqlx::query_as::<_, OptimizerGridPresetRecord>(
            r#"
            SELECT id, user_id, strategy_id, name, param_overrides, scope, created_at, updated_at
            FROM optimizer_grid_presets
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(preset_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn create(
        &self,
        user_id: Uuid,
        strategy_id: Uuid,
        name: &str,
        param_overrides: &Value,
        scope: &Value,
    ) -> Result<OptimizerGridPresetRecord, sqlx::Error> {
        let now = Utc::now();
        let id = Uuid::new_v4();
        sqlx::query_as::<_, OptimizerGridPresetRecord>(
            r#"
            INSERT INTO optimizer_grid_presets (
                id, user_id, strategy_id, name, param_overrides, scope, created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
            RETURNING id, user_id, strategy_id, name, param_overrides, scope, created_at, updated_at
            "#,
        )
        .bind(id)
        .bind(user_id)
        .bind(strategy_id)
        .bind(name)
        .bind(param_overrides)
        .bind(scope)
        .bind(now)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn update(
        &self,
        user_id: Uuid,
        preset_id: Uuid,
        name: &str,
        param_overrides: &Value,
        scope: &Value,
    ) -> Result<Option<OptimizerGridPresetRecord>, sqlx::Error> {
        let now = Utc::now();
        sqlx::query_as::<_, OptimizerGridPresetRecord>(
            r#"
            UPDATE optimizer_grid_presets
            SET name = $3,
                param_overrides = $4,
                scope = $5,
                updated_at = $6
            WHERE user_id = $1 AND id = $2
            RETURNING id, user_id, strategy_id, name, param_overrides, scope, created_at, updated_at
            "#,
        )
        .bind(user_id)
        .bind(preset_id)
        .bind(name)
        .bind(param_overrides)
        .bind(scope)
        .bind(now)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn delete(&self, user_id: Uuid, preset_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            r#"
            DELETE FROM optimizer_grid_presets
            WHERE user_id = $1 AND id = $2
            "#,
        )
        .bind(user_id)
        .bind(preset_id)
        .execute(&self.pool)
        .await?;

        Ok(result.rows_affected() > 0)
    }
}
