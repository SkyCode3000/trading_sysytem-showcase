use super::*;

#[derive(Debug, Deserialize)]
pub struct SaveStrategyRequest {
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

pub type StrategyResponse = ScriptResponse;

impl From<SavedScriptSummary> for ScriptSummaryResponse {
    fn from(s: SavedScriptSummary) -> Self {
        Self {
            id: s.strategy.id.to_string(),
            name: s.strategy.name,
            kind: s.strategy.kind,
            is_public: s.strategy.is_public,
            version: s.version,
            created_at: s.strategy.created_at.timestamp_millis(),
            updated_at: s.strategy.updated_at.timestamp_millis(),
        }
    }
}

impl From<StrategyWithCode> for ScriptResponse {
    fn from(s: StrategyWithCode) -> Self {
        Self {
            id: s.strategy.id.to_string(),
            name: s.strategy.name,
            code: s.code,
            kind: s.strategy.kind,
            is_public: s.strategy.is_public,
            version: s.version,
            created_at: s.strategy.created_at.timestamp_millis(),
            updated_at: s.strategy.updated_at.timestamp_millis(),
        }
    }
}

pub(super) fn normalize_kind(raw: Option<String>) -> String {
    match raw.as_deref() {
        Some("library") => "library",
        Some("indicator") => "indicator",
        _ => "strategy",
    }
    .to_string()
}
