use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::postgres::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct StrategyPassportArtifactRecord {
    pub id: Uuid,
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub certification_job_id: Option<Uuid>,
    pub artifact_key: String,
    pub readiness_state: String,
    pub trust_score: f64,
    pub risk_level: String,
    pub code_checksum: String,
    pub grid_hash: Option<String>,
    pub market_slots: i32,
    pub coverage_score: f64,
    pub confidence_score: Option<f64>,
    pub evidence: Value,
    pub passport: Value,
    pub snapshot: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct NewStrategyPassportArtifact {
    pub user_id: Uuid,
    pub script_id: Uuid,
    pub certification_job_id: Uuid,
    pub artifact_key: String,
    pub readiness_state: String,
    pub trust_score: f64,
    pub risk_level: String,
    pub code_checksum: String,
    pub grid_hash: Option<String>,
    pub market_slots: i32,
    pub coverage_score: f64,
    pub confidence_score: Option<f64>,
    pub evidence: Value,
    pub passport: Value,
    pub snapshot: Value,
}

pub struct StrategyPassportArtifactRepository {
    pool: PgPool,
}

impl StrategyPassportArtifactRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn create_for_job(
        &self,
        artifact: NewStrategyPassportArtifact,
    ) -> Result<StrategyPassportArtifactRecord, sqlx::Error> {
        let id = Uuid::new_v4();
        sqlx::query_as::<_, StrategyPassportArtifactRecord>(
            r#"
            WITH inserted AS (
                INSERT INTO strategy_passport_artifacts (
                    id, user_id, script_id, certification_job_id, artifact_key,
                    readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                    market_slots, coverage_score, confidence_score, evidence, passport, snapshot
                )
                VALUES (
                    $1, $2, $3, $4, $5,
                    $6, $7, $8, $9, $10,
                    $11, $12, $13, $14, $15, $16
                )
                ON CONFLICT (certification_job_id) WHERE certification_job_id IS NOT NULL
                DO NOTHING
                RETURNING id, user_id, script_id, certification_job_id, artifact_key,
                          readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                          market_slots, coverage_score, confidence_score,
                          evidence, passport, snapshot, created_at
            )
            SELECT id, user_id, script_id, certification_job_id, artifact_key,
                   readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                   market_slots, coverage_score, confidence_score,
                   evidence, passport, snapshot, created_at
            FROM inserted
            UNION ALL
            SELECT id, user_id, script_id, certification_job_id, artifact_key,
                   readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                   market_slots, coverage_score, confidence_score,
                   evidence, passport, snapshot, created_at
            FROM strategy_passport_artifacts
            WHERE certification_job_id = $4
            LIMIT 1
            "#,
        )
        .bind(id)
        .bind(artifact.user_id)
        .bind(artifact.script_id)
        .bind(artifact.certification_job_id)
        .bind(artifact.artifact_key)
        .bind(artifact.readiness_state)
        .bind(artifact.trust_score)
        .bind(artifact.risk_level)
        .bind(artifact.code_checksum)
        .bind(artifact.grid_hash)
        .bind(artifact.market_slots)
        .bind(artifact.coverage_score)
        .bind(artifact.confidence_score)
        .bind(artifact.evidence)
        .bind(artifact.passport)
        .bind(artifact.snapshot)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn for_certification_job(
        &self,
        certification_job_id: Uuid,
    ) -> Result<Option<StrategyPassportArtifactRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyPassportArtifactRecord>(
            r#"
            SELECT id, user_id, script_id, certification_job_id, artifact_key,
                   readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                   market_slots, coverage_score, confidence_score,
                   evidence, passport, snapshot, created_at
            FROM strategy_passport_artifacts
            WHERE certification_job_id = $1
            LIMIT 1
            "#,
        )
        .bind(certification_job_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn latest_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
    ) -> Result<Option<StrategyPassportArtifactRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyPassportArtifactRecord>(
            r#"
            SELECT id, user_id, script_id, certification_job_id, artifact_key,
                   readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                   market_slots, coverage_score, confidence_score,
                   evidence, passport, snapshot, created_at
            FROM strategy_passport_artifacts
            WHERE user_id = $1 AND script_id = $2
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn list_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
        limit: i64,
    ) -> Result<Vec<StrategyPassportArtifactRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyPassportArtifactRecord>(
            r#"
            SELECT id, user_id, script_id, certification_job_id, artifact_key,
                   readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                   market_slots, coverage_score, confidence_score,
                   evidence, passport, snapshot, created_at
            FROM strategy_passport_artifacts
            WHERE user_id = $1 AND script_id = $2
            ORDER BY created_at DESC
            LIMIT $3
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
    }

    pub async fn get_for_script(
        &self,
        user_id: Uuid,
        script_id: Uuid,
        artifact_id: Uuid,
    ) -> Result<Option<StrategyPassportArtifactRecord>, sqlx::Error> {
        sqlx::query_as::<_, StrategyPassportArtifactRecord>(
            r#"
            SELECT id, user_id, script_id, certification_job_id, artifact_key,
                   readiness_state, trust_score, risk_level, code_checksum, grid_hash,
                   market_slots, coverage_score, confidence_score,
                   evidence, passport, snapshot, created_at
            FROM strategy_passport_artifacts
            WHERE user_id = $1 AND script_id = $2 AND id = $3
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .bind(script_id)
        .bind(artifact_id)
        .fetch_optional(&self.pool)
        .await
    }
}
