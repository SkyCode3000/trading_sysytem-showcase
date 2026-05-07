use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct ScriptRecord {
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
pub struct ScriptWithCode {
    pub script: ScriptRecord,
    pub code: String,
    pub version: i32,
}

#[derive(Debug, Clone)]
pub struct SavedScriptSummary {
    pub script: ScriptRecord,
    pub version: i32,
}

#[derive(Debug, Clone)]
pub struct ScriptImportSource {
    pub name: String,
    pub kind: String,
    pub code: String,
    pub inputs_schema: serde_json::Value,
}

#[derive(Debug, Clone)]
pub struct LibrarySourceMatch {
    pub script_id: Uuid,
    pub author_username: String,
    pub library_name: String,
    pub version_maj: Option<i32>,
    pub code: String,
}

#[derive(Debug, Clone)]
pub struct ScriptSaveRequest {
    pub id: Uuid,
    pub owner_id: Uuid,
    pub name: String,
    pub kind: String,
    pub is_public: bool,
    pub code: String,
    pub inputs_schema: serde_json::Value,
}

#[derive(Debug, Clone, Default)]
pub struct ScriptDeleteBlockers {
    pub active_linked_bots: i64,
    pub linked_schedules: i64,
    pub active_optimizer_runs: i64,
}

impl ScriptDeleteBlockers {
    pub fn is_blocked(&self) -> bool {
        self.active_linked_bots > 0 || self.linked_schedules > 0 || self.active_optimizer_runs > 0
    }
}

#[derive(Debug, Clone)]
pub enum ScriptDeleteOutcome {
    Deleted,
    NotFound,
    SharedLibrarySource,
    Blocked(ScriptDeleteBlockers),
}
