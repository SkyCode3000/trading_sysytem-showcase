//! Strategy repository backed by Postgres

use chrono::{DateTime, Utc};
use sha2::{Digest, Sha256};
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct StrategyRecord {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub name: String,
    pub kind: String,
    pub is_public: bool,
    pub current_version: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct StrategyWithCode {
    pub strategy: StrategyRecord,
    pub code: String,
    pub version: i32,
}

#[derive(Debug, Clone)]
pub struct SavedScriptSummary {
    pub strategy: StrategyRecord,
    pub version: i32,
}

#[derive(Debug, Clone)]
pub struct StrategySaveRequest {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub name: String,
    pub kind: String,
    pub is_public: bool,
    pub code: String,
    pub inputs_schema: serde_json::Value,
}

pub struct StrategyRepository {
    pool: PgPool,
}

impl StrategyRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_public_summaries(&self) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM strategies s
            WHERE s.is_public = true
            ORDER BY s.updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_public(&self) -> Result<Vec<StrategyWithCode>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM strategies s
            JOIN strategy_versions v
              ON v.strategy_id = s.id AND v.version = s.current_version
            WHERE s.is_public = true
            ORDER BY s.updated_at DESC
            "#,
        )
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_strategy_with_code).collect()
    }

    pub async fn list_owned_summaries(
        &self,
        owner_id: Uuid,
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM strategies s
            WHERE s.owner_id = $1
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_visible_summaries(
        &self,
        owner_id: Option<Uuid>,
        query: Option<&str>,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM strategies s
            WHERE (s.is_public = true OR ($1::uuid IS NOT NULL AND s.owner_id = $1))
              AND ($2::text IS NULL OR s.name ILIKE ('%' || $2 || '%'))
            ORDER BY s.updated_at DESC
            LIMIT $3 OFFSET $4
            "#,
        )
        .bind(owner_id)
        .bind(query)
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_visible_summaries_by_ids(
        &self,
        owner_id: Option<Uuid>,
        ids: &[Uuid],
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }

        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM strategies s
            WHERE (s.is_public = true OR ($1::uuid IS NOT NULL AND s.owner_id = $1))
              AND s.id = ANY($2::uuid[])
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .bind(ids.to_vec())
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_owned(&self, owner_id: Uuid) -> Result<Vec<StrategyWithCode>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM strategies s
            JOIN strategy_versions v
              ON v.strategy_id = s.id AND v.version = s.current_version
            WHERE s.owner_id = $1
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_strategy_with_code).collect()
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<StrategyWithCode>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM strategies s
            JOIN strategy_versions v
              ON v.strategy_id = s.id AND v.version = s.current_version
            WHERE s.id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_strategy_with_code).transpose()?)
    }

    pub async fn save(&self, req: StrategySaveRequest) -> Result<StrategyWithCode, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        let now = Utc::now();
        let checksum = compute_checksum(&req.code);

        let owner_row = sqlx::query(
            r#"
            SELECT owner_id, current_version
            FROM strategies
            WHERE id = $1
            "#,
        )
        .bind(req.id)
        .fetch_optional(&mut *tx)
        .await?;

        let next_version = if let Some(row) = owner_row {
            let owner_id: Uuid = row.get("owner_id");
            if owner_id != req.owner_id {
                return Err(sqlx::Error::RowNotFound);
            }
            let current_version: i32 = row.get("current_version");
            sqlx::query(
                r#"
                UPDATE strategies
                SET name = $2,
                    kind = $3,
                    is_public = $4,
                    current_version = $5,
                    updated_at = $6
                WHERE id = $1
                "#,
            )
            .bind(req.id)
            .bind(&req.name)
            .bind(&req.kind)
            .bind(req.is_public)
            .bind(current_version + 1)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            current_version + 1
        } else {
            sqlx::query(
                r#"
                INSERT INTO strategies
                  (id, owner_id, name, kind, is_public, current_version, created_at, updated_at)
                VALUES
                  ($1, $2, $3, $4, $5, 1, $6, $6)
                "#,
            )
            .bind(req.id)
            .bind(req.owner_id)
            .bind(&req.name)
            .bind(&req.kind)
            .bind(req.is_public)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            1
        };

        sqlx::query(
            r#"
            INSERT INTO strategy_versions
              (id, strategy_id, version, code, checksum, inputs_schema, created_at)
            VALUES
              ($1, $2, $3, $4, $5, $6, $7)
            "#,
        )
        .bind(Uuid::new_v4())
        .bind(req.id)
        .bind(next_version)
        .bind(&req.code)
        .bind(checksum)
        .bind(req.inputs_schema)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let row = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM strategies s
            JOIN strategy_versions v
              ON v.strategy_id = s.id AND v.version = s.current_version
            WHERE s.id = $1
            "#,
        )
        .bind(req.id)
        .fetch_one(&mut *tx)
        .await?;

        tx.commit().await?;

        row_to_strategy_with_code(row)
    }

    pub async fn delete(&self, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM strategies WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn delete_owned(&self, id: Uuid, owner_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM strategies WHERE id = $1 AND owner_id = $2")
            .bind(id)
            .bind(owner_id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() > 0)
    }
}

fn compute_checksum(code: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(code.as_bytes());
    let output = hasher.finalize();
    hex::encode(output)
}

fn row_to_strategy_record(row: &sqlx::postgres::PgRow) -> StrategyRecord {
    StrategyRecord {
        id: row.get("id"),
        owner_id: row.get("owner_id"),
        name: row.get("name"),
        kind: row.get("kind"),
        is_public: row.get("is_public"),
        current_version: row.get("current_version"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    }
}

fn row_to_saved_script_summary(
    row: sqlx::postgres::PgRow,
) -> Result<SavedScriptSummary, sqlx::Error> {
    let strategy = row_to_strategy_record(&row);
    let version = strategy.current_version;
    Ok(SavedScriptSummary { strategy, version })
}

fn row_to_strategy_with_code(row: sqlx::postgres::PgRow) -> Result<StrategyWithCode, sqlx::Error> {
    let strategy = row_to_strategy_record(&row);
    let code: String = row.get("code");
    let version: i32 = row.get("version");
    Ok(StrategyWithCode {
        strategy,
        code,
        version,
    })
}
