use std::path::PathBuf;

use pine_compiler::CompilerConfig;
use pine_ir::{program::PineVersion, IrProgram};
use serde::{Deserialize, Serialize};

use super::input_schema::{infer_program_input_kinds, resolved_input_kind};
use crate::compiler_cache::{compile_cached, Diagnostic, ENGINE_SEMANTICS_VERSION};
use crate::error::ApiError;
use crate::performance::{compile_performance_response, CompilePerformanceResponse};
use crate::services::query::optional_trimmed;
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

#[derive(Debug)]
pub struct CompileScriptOutput {
    pub response: CompileResponse,
    pub from_cache: bool,
    pub instruction_count: usize,
}

pub async fn compile_script(
    state: &AppState,
    req: CompileRequest,
) -> Result<CompileScriptOutput, ApiError> {
    let config = build_compiler_config(state, &req);
    let cached = compile_cached(state, &req.code, &config).await?;

    let instruction_count = cached.program.instructions.len();
    let inputs_schema = build_inputs_schema(&cached.program);
    let script_metadata = build_script_metadata(&cached.program);
    let compile_log = build_compile_log(&cached.diagnostics);
    let performance = cached
        .performance
        .as_ref()
        .map(|perf| compile_performance_response(perf, cached.from_cache));

    Ok(CompileScriptOutput {
        response: CompileResponse {
            ir_id: cached.ir_id,
            inputs_schema,
            diagnostics: cached.diagnostics,
            compile_log,
            script_metadata,
            engine_version: env!("CARGO_PKG_VERSION").to_string(),
            engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
            performance,
        },
        from_cache: cached.from_cache,
        instruction_count,
    })
}

fn build_compiler_config(state: &AppState, req: &CompileRequest) -> CompilerConfig {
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
        for path in paths
            .iter()
            .filter_map(|path| optional_trimmed(Some(path.as_str())))
        {
            library_paths.push(PathBuf::from(path));
        }
    }

    CompilerConfig {
        pine_version,
        strict_mode,
        dynamic_requests,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths,
        library_sources: Default::default(),
        source_path: req.source_path.as_ref().map(PathBuf::from),
        specialize_default_inputs: false,
    }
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
