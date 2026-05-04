//! Compile endpoint

use axum::{extract::State, http::StatusCode, Json};

use super::common::{debug_log, error_response, ErrorResponse};
use crate::services::compile as compile_service;
use crate::state::AppState;

pub(crate) use compile_service::build_script_metadata;
pub use compile_service::{CompileRequest, CompileResponse};

/// Compile Pine Script to IR
pub async fn compile_handler(
    State(state): State<AppState>,
    Json(req): Json<CompileRequest>,
) -> Result<Json<CompileResponse>, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== COMPILE REQUEST ===");
    debug_log(&format!("Code length: {} chars", req.code.len()));
    if let Some(source_path) = req.source_path.as_deref() {
        debug_log(&format!("Source path: {}", source_path));
    }

    let output = compile_service::compile_script(&state, req)
        .await
        .map_err(|error| {
            debug_log(&format!("COMPILE ERROR: {}", error.message));
            error_response(error)
        })?;

    if output.from_cache {
        debug_log("Compilation cache hit");
    } else {
        debug_log("Compilation SUCCESS");
        debug_log(&format!("Instructions count: {}", output.instruction_count));
    }

    debug_log(&format!("IR ID: {}", output.response.ir_id));

    Ok(Json(output.response))
}
