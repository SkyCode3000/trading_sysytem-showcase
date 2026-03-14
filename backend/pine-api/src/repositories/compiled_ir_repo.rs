//! Compiled IR cache repository backed by Postgres

use chrono::{DateTime, Utc};
use sqlx::types::Json;
use sqlx::{postgres::PgPool, Row};

use pine_ir::IrProgram;

#[derive(Debug, Clone)]
pub struct CompiledIrRecord {
    pub ir_id: String,
    pub ir_hash: String,
    pub program: IrProgram,
    pub diagnostics: serde_json::Value,
    pub engine_version: String,
    pub engine_semantics_version: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct CompiledIrUpsert {
    pub ir_id: String,
    pub ir_hash: String,
    pub pine_version: String,
    pub strict_mode: bool,
    pub dynamic_requests: bool,
    pub max_lookback: i32,
    pub library_paths: Vec<String>,
    pub source_path: Option<String>,
    pub engine_version: String,
    pub engine_semantics_version: String,
    pub program: IrProgram,
    pub diagnostics: serde_json::Value,
}

#[derive(Clone)]
pub struct CompiledIrRepository {
    pool: PgPool,
}

impl CompiledIrRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn get(&self, ir_id: &str) -> Result<Option<CompiledIrRecord>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT ir_id,
                   ir_hash,
                   program,
                   diagnostics,
                   engine_version,
                   engine_semantics_version,
                   created_at,
                   updated_at
            FROM compiled_ir
            WHERE ir_id = $1
            "#,
        )
        .bind(ir_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row
            .map(|row| -> Result<CompiledIrRecord, sqlx::Error> {
                let program: Json<IrProgram> = row.try_get("program")?;
                let diagnostics: serde_json::Value = row.try_get("diagnostics")?;
                Ok(CompiledIrRecord {
                    ir_id: row.try_get("ir_id")?,
                    ir_hash: row.try_get("ir_hash")?,
                    program: program.0,
                    diagnostics,
                    engine_version: row.try_get("engine_version")?,
                    engine_semantics_version: row.try_get("engine_semantics_version")?,
                    created_at: row.try_get("created_at")?,
                    updated_at: row.try_get("updated_at")?,
                })
            })
            .transpose()?)
    }

    pub async fn get_program(&self, ir_id: &str) -> Result<Option<IrProgram>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT program
            FROM compiled_ir
            WHERE ir_id = $1
            "#,
        )
        .bind(ir_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row
            .map(|row| {
                row.try_get::<Json<IrProgram>, _>("program")
                    .map(|json| json.0)
            })
            .transpose()?)
    }

    pub async fn upsert(&self, entry: CompiledIrUpsert) -> Result<(), sqlx::Error> {
        sqlx::query(
            r#"
            INSERT INTO compiled_ir (
                ir_id,
                ir_hash,
                pine_version,
                strict_mode,
                dynamic_requests,
                max_lookback,
                library_paths,
                source_path,
                engine_version,
                engine_semantics_version,
                program,
                diagnostics,
                created_at,
                updated_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now(), now()
            )
            ON CONFLICT (ir_id) DO UPDATE SET
                ir_hash = EXCLUDED.ir_hash,
                pine_version = EXCLUDED.pine_version,
                strict_mode = EXCLUDED.strict_mode,
                dynamic_requests = EXCLUDED.dynamic_requests,
                max_lookback = EXCLUDED.max_lookback,
                library_paths = EXCLUDED.library_paths,
                source_path = EXCLUDED.source_path,
                engine_version = EXCLUDED.engine_version,
                engine_semantics_version = EXCLUDED.engine_semantics_version,
                program = EXCLUDED.program,
                diagnostics = EXCLUDED.diagnostics,
                updated_at = now()
            "#,
        )
        .bind(&entry.ir_id)
        .bind(&entry.ir_hash)
        .bind(&entry.pine_version)
        .bind(entry.strict_mode)
        .bind(entry.dynamic_requests)
        .bind(entry.max_lookback)
        .bind(&entry.library_paths)
        .bind(&entry.source_path)
        .bind(&entry.engine_version)
        .bind(&entry.engine_semantics_version)
        .bind(Json(entry.program))
        .bind(entry.diagnostics)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
