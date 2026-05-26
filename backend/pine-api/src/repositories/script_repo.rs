//! Script repository backed by Postgres

use chrono::Utc;
use sqlx::{postgres::PgPool, Row};
use uuid::Uuid;

mod checksum;
mod row_mapping;
mod types;

use checksum::compute_checksum;
use row_mapping::{
    row_to_library_source_match, row_to_saved_script_summary, row_to_script_with_code,
};
#[allow(unused_imports)]
pub use types::{
    LibrarySourceMatch, SavedScriptSummary, ScriptDeleteBlockers, ScriptDeleteOutcome,
    ScriptImportSource, ScriptRecord, ScriptSaveRequest, ScriptWithCode,
};

pub struct ScriptRepository {
    pool: PgPool,
}

const ABSOLUTELY_READY_STRATEGY_CONDITION: &str = r#"
EXISTS (
    SELECT 1
    FROM script_engine_status es
    WHERE es.script_id = s.id
      AND es.last_version = s.current_version
      AND es.tv_parity_status = 'matched'
      AND es.xlsx_parity_status = 'matched'
      AND es.table_parity_status = 'matched'
      AND es.cpu_gpu_exact_parity_status = 'matched'
      AND es.cpu_gpu_fast_parity_status = 'matched'
)
AND EXISTS (
    SELECT 1
    FROM tradingview_golden_captures g
    WHERE g.script_id = s.id
      AND g.capture_status = 'usable'
)
"#;

fn strategy_user_availability_condition(owner_predicate: Option<&str>) -> String {
    let owner_clause = owner_predicate
        .map(|predicate| format!(" OR ({predicate})"))
        .unwrap_or_default();
    format!("(s.kind <> 'strategy'{owner_clause} OR ({ABSOLUTELY_READY_STRATEGY_CONDITION}))")
}

fn script_quality_condition(require_cpu_gpu_parity: bool) -> String {
    if require_cpu_gpu_parity {
        format!("s.kind = 'strategy' AND ({ABSOLUTELY_READY_STRATEGY_CONDITION})")
    } else {
        "true".to_string()
    }
}

impl ScriptRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list_public_summaries(&self) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let query = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            WHERE s.is_public = true
              AND s.deleted_at IS NULL
              AND {}
            ORDER BY s.updated_at DESC
            "#,
            strategy_user_availability_condition(None)
        );
        let rows = sqlx::query(&query).fetch_all(&self.pool).await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_public(&self) -> Result<Vec<ScriptWithCode>, sqlx::Error> {
        let query = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            WHERE s.is_public = true
              AND s.deleted_at IS NULL
              AND {}
            ORDER BY s.updated_at DESC
            "#,
            strategy_user_availability_condition(None)
        );
        let rows = sqlx::query(&query).fetch_all(&self.pool).await?;

        rows.into_iter().map(row_to_script_with_code).collect()
    }

    pub async fn list_owned_summaries(
        &self,
        owner_id: Uuid,
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_owned_summaries_windowed(
        &self,
        owner_id: Uuid,
        query: Option<&str>,
        kind: Option<&str>,
        require_cpu_gpu_parity: bool,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let sql = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
              AND ($2::text IS NULL OR s.name ILIKE ('%' || $2 || '%'))
              AND ($3::text IS NULL OR s.kind = $3)
              AND {}
              AND NOT EXISTS (
                  SELECT 1
                  FROM script_source_metadata m
                  WHERE m.script_id = s.id
              )
            ORDER BY s.updated_at DESC
            LIMIT $4 OFFSET $5
            "#,
            script_quality_condition(require_cpu_gpu_parity)
        );
        let rows = sqlx::query(&sql)
            .bind(owner_id)
            .bind(query)
            .bind(kind)
            .bind(limit)
            .bind(offset)
            .fetch_all(&self.pool)
            .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_owned_summaries_by_ids(
        &self,
        owner_id: Uuid,
        ids: &[Uuid],
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }

        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
              AND s.id = ANY($2::uuid[])
              AND NOT EXISTS (
                  SELECT 1
                  FROM script_source_metadata m
                  WHERE m.script_id = s.id
              )
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .bind(ids.to_vec())
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_library_summaries(
        &self,
        query: Option<&str>,
        kind: Option<&str>,
        require_cpu_gpu_parity: bool,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let sql = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            JOIN script_source_metadata m
              ON m.script_id = s.id
            WHERE s.deleted_at IS NULL
              AND ($1::text IS NULL OR s.name ILIKE ('%' || $1 || '%')
                   OR m.remote_name ILIKE ('%' || $1 || '%')
                   OR m.author_username ILIKE ('%' || $1 || '%'))
              AND ($2::text IS NULL OR s.kind = $2)
              AND {}
              AND {}
            ORDER BY
              COALESCE(m.likes_count, 0) DESC,
              COALESCE(m.views_count, 0) DESC,
              m.updated_at DESC,
              s.updated_at DESC
            LIMIT $3 OFFSET $4
            "#,
            script_quality_condition(require_cpu_gpu_parity),
            strategy_user_availability_condition(None)
        );
        let rows = sqlx::query(&sql)
            .bind(query)
            .bind(kind)
            .bind(limit)
            .bind(offset)
            .fetch_all(&self.pool)
            .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_library_summaries_by_ids(
        &self,
        ids: &[Uuid],
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }

        let query = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            JOIN script_source_metadata m
              ON m.script_id = s.id
            WHERE s.id = ANY($1::uuid[])
              AND s.deleted_at IS NULL
              AND {}
            ORDER BY
              COALESCE(m.likes_count, 0) DESC,
              COALESCE(m.views_count, 0) DESC,
              m.updated_at DESC,
              s.updated_at DESC
            "#,
            strategy_user_availability_condition(None)
        );
        let rows = sqlx::query(&query)
            .bind(ids.to_vec())
            .fetch_all(&self.pool)
            .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_visible_summaries(
        &self,
        owner_id: Option<Uuid>,
        query: Option<&str>,
        kind: Option<&str>,
        require_cpu_gpu_parity: bool,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<SavedScriptSummary>, sqlx::Error> {
        let sql = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            WHERE s.deleted_at IS NULL
              AND (s.is_public = true OR ($1::uuid IS NOT NULL AND s.owner_id = $1))
              AND {}
              AND ($2::text IS NULL OR s.name ILIKE ('%' || $2 || '%'))
              AND ($3::text IS NULL OR s.kind = $3)
              AND {}
            ORDER BY s.updated_at DESC
            LIMIT $4 OFFSET $5
            "#,
            strategy_user_availability_condition(Some("$1::uuid IS NOT NULL AND s.owner_id = $1")),
            script_quality_condition(require_cpu_gpu_parity)
        );
        let rows = sqlx::query(&sql)
            .bind(owner_id)
            .bind(query)
            .bind(kind)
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

        let query = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at
            FROM scripts s
            WHERE s.deleted_at IS NULL
              AND (s.is_public = true OR ($1::uuid IS NOT NULL AND s.owner_id = $1))
              AND {}
              AND s.id = ANY($2::uuid[])
            ORDER BY s.updated_at DESC
            "#,
            strategy_user_availability_condition(Some("$1::uuid IS NOT NULL AND s.owner_id = $1"))
        );
        let rows = sqlx::query(&query)
            .bind(owner_id)
            .bind(ids.to_vec())
            .fetch_all(&self.pool)
            .await?;

        rows.into_iter().map(row_to_saved_script_summary).collect()
    }

    pub async fn list_owned(&self, owner_id: Uuid) -> Result<Vec<ScriptWithCode>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_script_with_code).collect()
    }

    pub async fn list_owned_by_kind(
        &self,
        owner_id: Uuid,
        kind: &str,
    ) -> Result<Vec<ScriptWithCode>, sqlx::Error> {
        let rows = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            WHERE s.owner_id = $1
              AND s.deleted_at IS NULL
              AND s.kind = $2
            ORDER BY s.updated_at DESC
            "#,
        )
        .bind(owner_id)
        .bind(kind)
        .fetch_all(&self.pool)
        .await?;

        rows.into_iter().map(row_to_script_with_code).collect()
    }

    pub async fn list_library_by_kind(
        &self,
        kind: &str,
    ) -> Result<Vec<ScriptWithCode>, sqlx::Error> {
        let query = format!(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            JOIN script_source_metadata m
              ON m.script_id = s.id
            WHERE s.kind = $1
              AND s.deleted_at IS NULL
              AND {}
            ORDER BY
              COALESCE(m.likes_count, 0) DESC,
              COALESCE(m.views_count, 0) DESC,
              m.updated_at DESC,
              s.updated_at DESC
            "#,
            strategy_user_availability_condition(None)
        );
        let rows = sqlx::query(&query).bind(kind).fetch_all(&self.pool).await?;

        rows.into_iter().map(row_to_script_with_code).collect()
    }

    pub async fn get_library_import_source(
        &self,
        source_id: Uuid,
    ) -> Result<Option<ScriptImportSource>, sqlx::Error> {
        let query = format!(
            r#"
            SELECT s.name, s.kind, v.code, v.inputs_schema
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            JOIN script_source_metadata m
              ON m.script_id = s.id
            WHERE s.id = $1
              AND s.deleted_at IS NULL
              AND {}
            LIMIT 1
            "#,
            strategy_user_availability_condition(None)
        );
        let row = sqlx::query(&query)
            .bind(source_id)
            .fetch_optional(&self.pool)
            .await?;

        Ok(row.map(|row| ScriptImportSource {
            name: row.get("name"),
            kind: row.get("kind"),
            code: row.get("code"),
            inputs_schema: row.get("inputs_schema"),
        }))
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<ScriptWithCode>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT s.id, s.owner_id, s.name, s.kind, s.is_public, s.current_version,
                   s.created_at, s.updated_at, v.code, v.version
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            WHERE s.id = $1
              AND s.deleted_at IS NULL
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_script_with_code).transpose()?)
    }

    pub async fn get_current_inputs_schema(
        &self,
        id: Uuid,
    ) -> Result<Option<serde_json::Value>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT v.inputs_schema
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            WHERE s.id = $1
              AND s.deleted_at IS NULL
            LIMIT 1
            "#,
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| row.get("inputs_schema")))
    }

    pub async fn is_absolutely_ready_strategy(&self, id: Uuid) -> Result<bool, sqlx::Error> {
        let query = format!(
            r#"
            SELECT EXISTS (
                SELECT 1
                FROM scripts s
                WHERE s.id = $1
                  AND s.deleted_at IS NULL
                  AND s.kind = 'strategy'
                  AND ({ABSOLUTELY_READY_STRATEGY_CONDITION})
            ) AS ready
            "#
        );
        let row = sqlx::query(&query).bind(id).fetch_one(&self.pool).await?;
        Ok(row.get("ready"))
    }

    pub async fn find_tradingview_library_source(
        &self,
        author_username: &str,
        library_name: &str,
        version_maj: Option<i32>,
    ) -> Result<Option<LibrarySourceMatch>, sqlx::Error> {
        let row = sqlx::query(
            r#"
            SELECT s.id, s.name, m.author_username, m.version_maj, v.code
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            JOIN script_source_metadata m
              ON m.script_id = s.id
            WHERE s.kind = 'library'
              AND s.deleted_at IS NULL
              AND m.provider = 'tradingview'
              AND lower(m.author_username) = lower($1)
              AND (
                    lower(s.name) = lower($2)
                 OR lower(m.remote_name) = lower($2)
              )
              AND m.version_maj = $3::int
            ORDER BY s.updated_at DESC
            LIMIT 1
            "#,
        )
        .bind(author_username)
        .bind(library_name)
        .bind(version_maj)
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(row_to_library_source_match).transpose()?)
    }

    pub async fn save(&self, req: ScriptSaveRequest) -> Result<ScriptWithCode, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        let now = Utc::now();
        let checksum = compute_checksum(&req.code);

        let owner_row = sqlx::query(
            r#"
            SELECT owner_id, current_version, deleted_at
            FROM scripts
            WHERE id = $1
            FOR UPDATE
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
            let deleted_at: Option<chrono::DateTime<Utc>> = row.get("deleted_at");
            if deleted_at.is_some() {
                return Err(sqlx::Error::RowNotFound);
            }
            let current_version: i32 = row.get("current_version");
            let version_row = sqlx::query(
                r#"
                SELECT COALESCE(MAX(version), 0) AS max_version
                FROM script_versions
                WHERE script_id = $1
                "#,
            )
            .bind(req.id)
            .fetch_one(&mut *tx)
            .await?;
            let max_version: i32 = version_row.get("max_version");
            let next_version = current_version.max(max_version) + 1;
            sqlx::query(
                r#"
                UPDATE scripts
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
            .bind(next_version)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            next_version
        } else {
            sqlx::query(
                r#"
                INSERT INTO scripts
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
            INSERT INTO script_versions
              (id, script_id, version, code, checksum, inputs_schema, created_at)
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
            FROM scripts s
            JOIN script_versions v
              ON v.script_id = s.id AND v.version = s.current_version
            WHERE s.id = $1
              AND s.deleted_at IS NULL
            "#,
        )
        .bind(req.id)
        .fetch_one(&mut *tx)
        .await?;

        tx.commit().await?;

        row_to_script_with_code(row)
    }

    pub async fn delete(&self, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM scripts WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn delete_owned(&self, id: Uuid, owner_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM scripts WHERE id = $1 AND owner_id = $2")
            .bind(id)
            .bind(owner_id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() > 0)
    }

    pub async fn soft_delete_owned(
        &self,
        id: Uuid,
        owner_id: Uuid,
    ) -> Result<ScriptDeleteOutcome, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        let script = sqlx::query(
            r#"
            SELECT
                s.owner_id,
                s.deleted_at,
                EXISTS (
                    SELECT 1
                    FROM script_source_metadata m
                    WHERE m.script_id = s.id
                ) AS has_source_metadata
            FROM scripts s
            WHERE s.id = $1
            FOR UPDATE
            "#,
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;

        let Some(script) = script else {
            tx.rollback().await?;
            return Ok(ScriptDeleteOutcome::NotFound);
        };

        let stored_owner_id: Uuid = script.get("owner_id");
        let deleted_at: Option<chrono::DateTime<Utc>> = script.get("deleted_at");
        if stored_owner_id != owner_id || deleted_at.is_some() {
            tx.rollback().await?;
            return Ok(ScriptDeleteOutcome::NotFound);
        }

        let has_source_metadata: bool = script.get("has_source_metadata");
        if has_source_metadata {
            tx.rollback().await?;
            return Ok(ScriptDeleteOutcome::SharedLibrarySource);
        }

        let blockers = sqlx::query(
            r#"
            SELECT
                (
                    SELECT COUNT(*)
                    FROM bots
                    WHERE owner_id = $2
                      AND script_id = $1
                      AND status IN ('starting', 'running', 'stopping')
                ) AS active_linked_bots,
                (
                    SELECT COUNT(*)
                    FROM optimizer_schedules
                    WHERE user_id = $2
                      AND script_id = $1
                ) AS linked_schedules,
                (
                    SELECT COUNT(*)
                    FROM optimizer_runs
                    WHERE user_id = $2
                      AND request->>'script_id' = $1::text
                      AND status IN ('pending', 'queued', 'running', 'canceling')
                ) AS active_optimizer_runs
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .fetch_one(&mut *tx)
        .await?;

        let blockers = ScriptDeleteBlockers {
            active_linked_bots: blockers.get("active_linked_bots"),
            linked_schedules: blockers.get("linked_schedules"),
            active_optimizer_runs: blockers.get("active_optimizer_runs"),
        };
        if blockers.is_blocked() {
            tx.rollback().await?;
            return Ok(ScriptDeleteOutcome::Blocked(blockers));
        }

        sqlx::query(
            r#"
            UPDATE bots
            SET script_id = NULL,
                updated_at = now()
            WHERE owner_id = $2
              AND script_id = $1
              AND status NOT IN ('starting', 'running', 'stopping')
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            r#"
            UPDATE scripts
            SET deleted_at = now(),
                updated_at = now()
            WHERE id = $1
              AND owner_id = $2
              AND deleted_at IS NULL
            "#,
        )
        .bind(id)
        .bind(owner_id)
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;
        Ok(ScriptDeleteOutcome::Deleted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn availability_gate_requires_full_replay_stack() {
        let condition = strategy_user_availability_condition(None);
        for required in [
            "es.last_version = s.current_version",
            "es.tv_parity_status = 'matched'",
            "es.xlsx_parity_status = 'matched'",
            "es.table_parity_status = 'matched'",
            "es.cpu_gpu_exact_parity_status = 'matched'",
            "es.cpu_gpu_fast_parity_status = 'matched'",
            "g.capture_status = 'usable'",
        ] {
            assert!(
                condition.contains(required),
                "availability condition must include {required}"
            );
        }
    }

    #[test]
    fn availability_gate_allows_owner_drafts_but_filters_public_strategies() {
        let condition = strategy_user_availability_condition(Some("s.owner_id = $1"));
        assert!(condition.contains("s.kind <> 'strategy'"));
        assert!(condition.contains("OR (s.owner_id = $1)"));
        assert!(condition.contains("OR ("));
    }

    #[test]
    fn cpu_gpu_quality_filter_uses_strict_ready_gate() {
        let condition = script_quality_condition(true);
        for required in [
            "s.kind = 'strategy'",
            "es.last_version = s.current_version",
            "es.tv_parity_status = 'matched'",
            "es.xlsx_parity_status = 'matched'",
            "es.table_parity_status = 'matched'",
            "es.cpu_gpu_exact_parity_status = 'matched'",
            "es.cpu_gpu_fast_parity_status = 'matched'",
            "g.capture_status = 'usable'",
        ] {
            assert!(
                condition.contains(required),
                "CPU/GPU quality filter must include {required}"
            );
        }
    }
}
