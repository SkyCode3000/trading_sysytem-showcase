//! Database connection and migrations

use std::time::Duration;

use sqlx::{
    migrate::{AppliedMigration, Migrate, Migrator},
    postgres::PgPoolOptions,
    PgPool,
};
use tracing::info;

use crate::config::{DatabaseConfig, PartitionConfig};

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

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

        if std::env::var_os("PINE_SKIP_MIGRATIONS").is_none() {
            let mut conn = pool.acquire().await?;
            (&mut *conn).ensure_migrations_table().await?;
            let before = (&mut *conn).list_applied_migrations().await?;

            MIGRATOR.run_direct(&mut *conn).await?;

            let after = (&mut *conn).list_applied_migrations().await?;
            log_migration_report(&before, &after);
        }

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

fn log_migration_report(before: &[AppliedMigration], after: &[AppliedMigration]) {
    let after_versions = after
        .iter()
        .map(|migration| migration.version)
        .collect::<std::collections::HashSet<_>>();
    let before_versions = before
        .iter()
        .map(|migration| migration.version)
        .collect::<std::collections::HashSet<_>>();

    let applied_now = MIGRATOR
        .iter()
        .filter(|migration| after_versions.contains(&migration.version))
        .filter(|migration| !before_versions.contains(&migration.version))
        .map(|migration| format!("{} {}", migration.version, migration.description))
        .collect::<Vec<_>>();

    if applied_now.is_empty() {
        info!(
            applied_total = after.len(),
            available_total = MIGRATOR.iter().count(),
            "Database schema is up to date; no new migrations were applied"
        );
    } else {
        info!(
            applied_total = after.len(),
            available_total = MIGRATOR.iter().count(),
            newly_applied = applied_now.len(),
            migrations = %applied_now.join(", "),
            "Applied database migrations"
        );
    }
}
