//! Persistent exchange calibration profiles.

use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

pub struct ExchangeCalibrationRepository {
    pool: PgPool,
}

impl ExchangeCalibrationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn upsert_profile(
        &self,
        venue: &str,
        symbol: &str,
        timeframe: &str,
        liquidity_regime: &str,
        observation_count: u64,
        profile: Value,
    ) -> Result<(), sqlx::Error> {
        let observation_count = i64::try_from(observation_count).unwrap_or(i64::MAX);
        sqlx::query(
            r#"
            INSERT INTO exchange_calibration_profiles (
                id, venue, symbol, timeframe, liquidity_regime, observation_count, profile, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
            ON CONFLICT (venue, symbol, timeframe, liquidity_regime)
            DO UPDATE SET
                observation_count = EXCLUDED.observation_count,
                profile = EXCLUDED.profile,
                updated_at = NOW()
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(venue)
        .bind(symbol)
        .bind(timeframe)
        .bind(liquidity_regime)
        .bind(observation_count)
        .bind(profile)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
