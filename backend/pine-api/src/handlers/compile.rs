//! Compile endpoint

use axum::{extract::State, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::PathBuf;

use pine_compiler::{compile, CompilerConfig};
use pine_ir::program::PineVersion;

use super::common::{debug_log, error_response, ErrorResponse};
use crate::error::ApiError;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct CompileRequest {
    pub code: String,
    #[serde(default)]
    pub pine_version: Option<String>,
    #[serde(default)]
    pub compiler_flags: Option<CompilerFlags>,
    #[serde(default)]
    pub library_paths: Option<Vec<String>>,
    #[serde(default)]
    pub source_path: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct CompilerFlags {
    #[serde(default)]
    pub dynamic_requests: bool,
    #[serde(default)]
    pub strict_mode: bool,
}

#[derive(Debug, Serialize)]
pub struct CompileResponse {
    pub ir_id: String,
    pub inputs_schema: Vec<InputSchema>,
    pub diagnostics: Vec<Diagnostic>,
    pub compile_log: Vec<CompileLogEntry>,
    pub script_metadata: ScriptMetadata,
    pub engine_version: String,
    pub engine_semantics_version: String,
}

#[derive(Debug, Serialize)]
pub struct CompileLogEntry {
    pub level: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub col: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct ScriptMetadata {
    pub title: Option<String>,
    pub shorttitle: Option<String>,
    pub overlay: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub precision: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scale: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timeframe: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timeframe_gaps: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub explicit_plot_zorder: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub behind_chart: Option<bool>,
}

#[derive(Debug, Serialize, Clone)]
pub struct InputSchema {
    pub id: String,
    pub title: String,
    #[serde(rename = "type")]
    pub param_type: String,
    pub default: serde_json::Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub step: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<serde_json::Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tooltip: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inline: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub confirm: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct Diagnostic {
    pub severity: String,
    pub message: String,
    pub line: u32,
    pub col: u32,
}

/// Compile Pine Script to IR
pub async fn compile_handler(
    State(state): State<AppState>,
    Json(req): Json<CompileRequest>,
) -> Result<Json<CompileResponse>, (StatusCode, Json<ErrorResponse>)> {
    debug_log("=== COMPILE REQUEST ===");
    debug_log(&format!("Code length: {} chars", req.code.len()));
    debug_log(&format!("Code:\n{}", req.code));

    let pine_version = match req.pine_version.as_deref() {
        Some("v6") => PineVersion::V6,
        _ => PineVersion::V5,
    };

    let strict_mode = req
        .compiler_flags
        .as_ref()
        .map(|f| f.strict_mode)
        .unwrap_or(state.compiler_config().strict_mode);
    let dynamic_requests = req
        .compiler_flags
        .as_ref()
        .map(|f| f.dynamic_requests)
        .unwrap_or(false);

    let mut library_paths = state.compiler_config().library_paths.clone();
    if let Some(paths) = req.library_paths.as_ref() {
        for path in paths {
            if !path.trim().is_empty() {
                library_paths.push(PathBuf::from(path));
            }
        }
    }

    let source_path = req
        .source_path
        .as_ref()
        .map(|path| PathBuf::from(path));

    let config = CompilerConfig {
        pine_version,
        strict_mode,
        dynamic_requests,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths,
        source_path,
    };

    let output = compile(&req.code, config).map_err(|e| {
        debug_log(&format!("COMPILE ERROR: {}", e));
        error_response(ApiError::from(e))
    })?;

    debug_log("Compilation SUCCESS");
    debug_log(&format!(
        "Instructions count: {}",
        output.program.instructions.len()
    ));

    // Generate IR ID from code hash
    let mut hasher = Sha256::new();
    hasher.update(&req.code);
    hasher.update(format!("{:?}", pine_version).as_bytes());
    hasher.update(format!("strict={}", strict_mode).as_bytes());
    hasher.update(format!("dynamic_requests={}", dynamic_requests).as_bytes());
    hasher.update(b"engine_semantics=1.0.0");
    let hash = hasher.finalize();
    let ir_id = hex::encode(&hash[..16]);

    debug_log(&format!("IR ID: {}", ir_id));

    let inputs_schema: Vec<InputSchema> = output
        .program
        .inputs
        .iter()
        .map(|input| InputSchema {
            id: input.id.clone(),
            title: input.title.clone(),
            param_type: format!("{:?}", input.param_type).to_lowercase(),
            default: input.default_value.clone(),
            min: input.min,
            max: input.max,
            step: input.step,
            options: input.options.clone(),
            tooltip: input.tooltip.clone(),
            inline: input.inline.clone(),
            group: input.group.clone(),
            display: input.display,
            confirm: input.confirm,
            active: input.active,
        })
        .collect();

    let script_metadata = ScriptMetadata {
        title: output.program.metadata.title.clone(),
        shorttitle: output.program.metadata.shorttitle.clone(),
        overlay: output.program.metadata.overlay,
        format: output.program.metadata.format.clone(),
        precision: output.program.metadata.precision,
        scale: output.program.metadata.scale.clone(),
        timeframe: output.program.metadata.timeframe.clone(),
        timeframe_gaps: output.program.metadata.timeframe_gaps,
        explicit_plot_zorder: output.program.metadata.explicit_plot_zorder,
        behind_chart: output.program.metadata.behind_chart,
    };

    state.store_ir(ir_id.clone(), output.program).await;

    let diagnostics: Vec<Diagnostic> = output
        .diagnostics
        .iter()
        .map(|d| Diagnostic {
            severity: match d.severity {
                pine_compiler::Severity::Error => "error".to_string(),
                pine_compiler::Severity::Warning => "warn".to_string(),
                pine_compiler::Severity::Hint => "hint".to_string(),
            },
            message: d.message.clone(),
            line: d.line,
            col: d.col,
        })
        .collect();

    let compile_log: Vec<CompileLogEntry> = if diagnostics.is_empty() {
        vec![CompileLogEntry {
            level: "info".to_string(),
            message: "Compilation successful".to_string(),
            line: None,
            col: None,
        }]
    } else {
        diagnostics
            .iter()
            .map(|d| CompileLogEntry {
                level: d.severity.clone(),
                message: d.message.clone(),
                line: Some(d.line),
                col: Some(d.col),
            })
            .collect()
    };

    Ok(Json(CompileResponse {
        ir_id,
        inputs_schema,
        diagnostics,
        compile_log,
        script_metadata,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: "1.0.0".to_string(),
    }))
}
