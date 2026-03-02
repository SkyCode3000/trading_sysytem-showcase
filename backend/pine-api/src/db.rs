//! Database connection and migrations

use std::time::Duration;

use sqlx::{postgres::PgPoolOptions, PgPool};

use crate::config::{DatabaseConfig, PartitionConfig};

#[derive(Clone)]
pub struct Database {
    pool: PgPool,
}

impl Database {
    pub async fn connect(config: &DatabaseConfig) -> Result<Self, sqlx::Error> {
        let pool = PgPoolOptions::new()
            .max_connections(config.max_connections)
            .min_connections(config.min_connections)
            .acquire_timeout(Duration::from_secs(config.connect_timeout_secs))
            .connect(&config.url)
            .await?;

        sqlx::migrate!("./migrations").run(&pool).await?;

        Ok(Self { pool })
    }

    pub fn pool(&self) -> &PgPool {
        &self.pool
    }

    pub async fn run_partition_maintenance(
        &self,
        config: &PartitionConfig,
    ) -> Result<(), sqlx::Error> {
        sqlx::query("SELECT run_partition_maintenance($1, $2, $3, $4, $5, $6)")
            .bind(config.ohlcv_retention_days)
            .bind(config.ticks_retention_days)
            .bind(config.ohlcv_lookahead_months)
            .bind(config.ticks_lookahead_days)
            .bind(config.archive_enabled)
            .bind(&config.archive_schema)
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}
