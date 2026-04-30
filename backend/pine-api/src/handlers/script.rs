//! Saved script CRUD and compile endpoints

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use chrono::{DateTime, Utc};
use pine_compiler::CompilerConfig;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use uuid::Uuid;

use super::common::{error_response, error_response_with_code, ErrorResponse};
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::compile_jobs::{ScriptCompileArtifact, ScriptCompileStatus};
use crate::compiler_cache::{
    compile_cached, compiled_ir_artifact_skip_reason, estimate_ir_persistence,
};
use crate::error::ApiError;
use crate::events::{AppEvent, AppEventPayload};
use crate::paths::script_artifacts_dir;
use crate::repositories::script_engine_status_repo::ScriptEngineStatusUpsertRequest;
use crate::repositories::script_repo::{SavedScriptSummary, ScriptSaveRequest, ScriptWithCode};
use crate::state::AppState;
use pine_ir::program::PineVersion;
use pine_ir::{ErrorCode, ErrorMetadata};

mod artifacts;
mod compile_endpoints;
mod compile_flow;
mod compile_status;
mod crud;
mod ids;
mod list;
mod types;

use artifacts::*;
pub use compile_endpoints::{
    download_script_artifact, get_script_compile_status, queue_script_compile,
};
pub use compile_flow::resume_interrupted_script_compiles;
pub(crate) use compile_flow::{
    queue_owned_script_compile, save_owned_script_and_queue_compile,
    save_owned_script_without_queue_compile,
};
pub(crate) use compile_status::script_compile_status_or_default;
use compile_status::*;
pub use crud::{delete_script, get_script, import_library_script, save_script};
pub use list::list_scripts;
pub use types::{ScriptResponse, ScriptSummaryResponse};

const COMPILE_STATUS_FILE: &str = "compile-status.json";
