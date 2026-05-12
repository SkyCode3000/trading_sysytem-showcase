use super::*;

#[derive(Debug, Deserialize)]
pub struct SaveScriptRequest {
    pub id: Option<String>,
    pub name: String,
    pub code: String,
    pub kind: Option<String>,
    pub is_public: Option<bool>,
    pub inputs_schema: Option<serde_json::Value>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ScriptListQuery {
    pub q: Option<String>,
    pub query: Option<String>,
    pub ids: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub kind: Option<String>,
    pub quality: Option<String>,
    pub scope: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ScriptSummaryResponse {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub is_public: bool,
    pub version: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Serialize)]
pub struct ScriptResponse {
    pub id: String,
    pub name: String,
    pub code: String,
    pub kind: String,
    pub is_public: bool,
    pub version: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

impl From<SavedScriptSummary> for ScriptSummaryResponse {
    fn from(s: SavedScriptSummary) -> Self {
        Self {
            id: s.script.id.to_string(),
            name: s.script.name,
            kind: s.script.kind,
            is_public: s.script.is_public,
            version: s.version,
            created_at: s.script.created_at.timestamp_millis(),
            updated_at: s.script.updated_at.timestamp_millis(),
        }
    }
}

impl From<ScriptWithCode> for ScriptResponse {
    fn from(s: ScriptWithCode) -> Self {
        Self {
            id: s.script.id.to_string(),
            name: s.script.name,
            code: s.code,
            kind: s.script.kind,
            is_public: s.script.is_public,
            version: s.version,
            created_at: s.script.created_at.timestamp_millis(),
            updated_at: s.script.updated_at.timestamp_millis(),
        }
    }
}

pub(in crate::handlers::script) fn normalize_kind(raw: Option<String>) -> String {
    match raw.as_deref() {
        Some("library") => "library",
        Some("indicator") => "indicator",
        _ => "strategy",
    }
    .to_string()
}
