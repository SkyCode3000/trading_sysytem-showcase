//! Compile endpoint

use axum::{extract::State, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

use pine_compiler::CompilerConfig;
use pine_ir::{program::PineVersion, IrProgram};

use super::common::{debug_log, error_response, ErrorResponse};
use super::input_schema::{infer_program_input_kinds, resolved_input_kind};
use crate::compiler_cache::{compile_cached, Diagnostic, ENGINE_SEMANTICS_VERSION};
use crate::error::ApiError;
use crate::performance::{compile_performance_response, CompilePerformanceResponse};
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub performance: Option<CompilePerformanceResponse>,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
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
    pub input_kind: String,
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

fn build_inputs_schema(program: &IrProgram) -> Vec<InputSchema> {
    let input_kinds = infer_program_input_kinds(program);

    program
        .inputs
        .iter()
        .map(|input| InputSchema {
            id: input.id.clone(),
            title: input.title.clone(),
            param_type: format!("{:?}", input.param_type).to_lowercase(),
            input_kind: resolved_input_kind(input, &input_kinds).to_string(),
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
        .collect()
}

pub(crate) fn build_script_metadata(program: &IrProgram) -> ScriptMetadata {
    ScriptMetadata {
        kind: program.metadata.script_kind.clone(),
        title: program.metadata.title.clone(),
        shorttitle: program.metadata.shorttitle.clone(),
        overlay: program.metadata.overlay,
        format: program.metadata.format.clone(),
        precision: program.metadata.precision,
        scale: program.metadata.scale.clone(),
        timeframe: program.metadata.timeframe.clone(),
        timeframe_gaps: program.metadata.timeframe_gaps,
        explicit_plot_zorder: program.metadata.explicit_plot_zorder,
        behind_chart: program.metadata.behind_chart,
    }
}

fn build_compile_log(diagnostics: &[Diagnostic]) -> Vec<CompileLogEntry> {
    if diagnostics.is_empty() {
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
    }
}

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

    let pine_version = req
        .pine_version
        .as_deref()
        .and_then(PineVersion::parse_api_label)
        .unwrap_or(PineVersion::V1);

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

    let source_path = req.source_path.as_ref().map(|path| PathBuf::from(path));

    let config = CompilerConfig {
        pine_version,
        strict_mode,
        dynamic_requests,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths,
        library_sources: Default::default(),
        source_path,
    };

    let cached = compile_cached(&state, &req.code, &config)
        .await
        .map_err(|e| {
            debug_log(&format!("COMPILE ERROR: {}", e));
            error_response(ApiError::from(e))
        })?;

    if cached.from_cache {
        debug_log("Compilation cache hit");
    } else {
        debug_log("Compilation SUCCESS");
        debug_log(&format!(
            "Instructions count: {}",
            cached.program.instructions.len()
        ));
    }

    debug_log(&format!("IR ID: {}", cached.ir_id));

    let program = cached.program;
    let inputs_schema = build_inputs_schema(&program);
    let script_metadata = build_script_metadata(&program);
    let diagnostics = cached.diagnostics;
    let compile_log = build_compile_log(&diagnostics);
    let engine_version = env!("CARGO_PKG_VERSION").to_string();

    Ok(Json(CompileResponse {
        ir_id: cached.ir_id,
        inputs_schema,
        diagnostics,
        compile_log,
        script_metadata,
        engine_version,
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        performance: cached
            .performance
            .as_ref()
            .map(|perf| compile_performance_response(perf, cached.from_cache)),
    }))
}
