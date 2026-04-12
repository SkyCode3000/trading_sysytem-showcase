use super::types::{LibrarySourceMatch, SavedScriptSummary, ScriptRecord, ScriptWithCode};
use sqlx::Row;

fn row_to_script_record(row: &sqlx::postgres::PgRow) -> ScriptRecord {
    ScriptRecord {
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

pub(super) fn row_to_saved_script_summary(
    row: sqlx::postgres::PgRow,
) -> Result<SavedScriptSummary, sqlx::Error> {
    let script = row_to_script_record(&row);
    let version = script.current_version;
    Ok(SavedScriptSummary { script, version })
}

pub(super) fn row_to_script_with_code(
    row: sqlx::postgres::PgRow,
) -> Result<ScriptWithCode, sqlx::Error> {
    let script = row_to_script_record(&row);
    let code: String = row.get("code");
    let version: i32 = row.get("version");
    Ok(ScriptWithCode {
        script,
        code,
        version,
    })
}

pub(super) fn row_to_library_source_match(
    row: sqlx::postgres::PgRow,
) -> Result<LibrarySourceMatch, sqlx::Error> {
    Ok(LibrarySourceMatch {
        script_id: row.get("id"),
        author_username: row.get("author_username"),
        library_name: row.get("name"),
        version_maj: row.get("version_maj"),
        code: row.get("code"),
    })
}
