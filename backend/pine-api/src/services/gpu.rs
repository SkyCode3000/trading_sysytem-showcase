//! GPU API service helpers shared by HTTP handlers and control flows.

use axum::http::StatusCode;

use pine_compiler::CompilerConfig;
use pine_ir::program::PineVersion;
use pine_ir::{ErrorCode, ErrorMetadata};

use crate::api_models::gpu::{ExtractInputsResponse, InputSchemaItem};
use crate::compiler_cache::compile_cached;
use crate::error::ApiError;
use crate::services::input_schema::{infer_program_input_kinds, resolved_input_kind};
use crate::state::AppState;

const LEGACY_GPU_BACKTEST_DISABLED_MESSAGE: &str =
    "Legacy /v1/gpu/backtest endpoint is disabled. Use /v1/backtest with engine=cuda.";
const LEGACY_GPU_STATUS_DISABLED_MESSAGE: &str =
    "Legacy /v1/gpu/status endpoint is disabled. Use /v1/engine/compat with engine=cuda.";
const LEGACY_GPU_OPTIMIZE_DISABLED_MESSAGE: &str =
    "Legacy /v1/gpu/optimize endpoint is disabled. CUDA execution is exposed through /v1/backtest and optimizer workers.";
const NON_STRATEGY_NATIVE_CUDA_GAP: &str = "native codegen supports strategy programs only";

pub(crate) fn compiler_config_from_state(state: &AppState) -> CompilerConfig {
    CompilerConfig {
        pine_version: PineVersion::V1,
        strict_mode: state.compiler_config().strict_mode,
        dynamic_requests: false,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths: state.compiler_config().library_paths.clone(),
        library_sources: Default::default(),
        source_path: None,
    }
}

pub(crate) fn legacy_gpu_backtest_error() -> ApiError {
    legacy_gpu_endpoint_error(LEGACY_GPU_BACKTEST_DISABLED_MESSAGE)
}

pub(crate) fn legacy_gpu_optimize_error() -> ApiError {
    legacy_gpu_endpoint_error(LEGACY_GPU_OPTIMIZE_DISABLED_MESSAGE)
}

pub(crate) fn legacy_gpu_status_payload() -> serde_json::Value {
    serde_json::json!({
        "available": false,
        "disabled": true,
        "message": LEGACY_GPU_STATUS_DISABLED_MESSAGE,
    })
}

pub(crate) fn native_cuda_kernel_outcome(label: &str, ready: bool, reason: Option<&str>) -> String {
    if ready {
        format!("{label}: ready")
    } else if let Some(reason) = reason {
        format!("{label}: {reason}")
    } else {
        format!("{label}: unavailable")
    }
}

pub(crate) fn native_cuda_gap_is_expected(ready: bool, reason: Option<&str>) -> bool {
    ready
        || reason
            .map(native_cuda_error_is_expected_non_engine_gap)
            .unwrap_or(false)
}

pub(crate) async fn extract_inputs_for_code(
    state: &AppState,
    code: &str,
) -> Result<ExtractInputsResponse, ApiError> {
    let compiler_config = compiler_config_from_state(state);
    let compile_output = compile_cached(state, code, &compiler_config)
        .await
        .map_err(ApiError::from)?;
    let inputs = input_schema_from_program(&compile_output.program);

    Ok(ExtractInputsResponse {
        inputs,
        is_strategy: compile_output.program.is_strategy(),
    })
}

pub(crate) fn input_schema_from_program(program: &pine_ir::IrProgram) -> Vec<InputSchemaItem> {
    let input_kinds = infer_program_input_kinds(program);
    program
        .inputs
        .iter()
        .map(|input| InputSchemaItem {
            id: input.id.clone(),
            title: input.title.clone(),
            param_type: format!("{:?}", input.param_type),
            input_kind: resolved_input_kind(input, &input_kinds).to_string(),
            default_value: input.default_value.clone(),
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

fn legacy_gpu_endpoint_error(message: &'static str) -> ApiError {
    ApiError::new(
        StatusCode::GONE,
        ErrorCode::ApiInvalidRequest,
        message,
        ErrorMetadata::default(),
    )
}

fn native_cuda_error_is_expected_non_engine_gap(reason: &str) -> bool {
    reason.contains(NON_STRATEGY_NATIVE_CUDA_GAP)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_gpu_status_reports_disabled_endpoint() {
        let payload = legacy_gpu_status_payload();

        assert_eq!(payload["available"], false);
        assert_eq!(payload["disabled"], true);
        assert_eq!(payload["message"], LEGACY_GPU_STATUS_DISABLED_MESSAGE);
    }

    #[test]
    fn legacy_gpu_errors_use_gone_status() {
        let backtest = legacy_gpu_backtest_error();
        let optimize = legacy_gpu_optimize_error();

        assert_eq!(backtest.status, StatusCode::GONE);
        assert_eq!(backtest.code, ErrorCode::ApiInvalidRequest);
        assert_eq!(backtest.message, LEGACY_GPU_BACKTEST_DISABLED_MESSAGE);
        assert_eq!(optimize.status, StatusCode::GONE);
        assert_eq!(optimize.code, ErrorCode::ApiInvalidRequest);
        assert_eq!(optimize.message, LEGACY_GPU_OPTIMIZE_DISABLED_MESSAGE);
    }

    #[test]
    fn native_cuda_kernel_outcome_formats_status() {
        assert_eq!(
            native_cuda_kernel_outcome("exact", true, None),
            "exact: ready"
        );
        assert_eq!(
            native_cuda_kernel_outcome("fast", false, Some("unsupported feature")),
            "fast: unsupported feature"
        );
        assert_eq!(
            native_cuda_kernel_outcome("fast", false, None),
            "fast: unavailable"
        );
    }

    #[test]
    fn native_cuda_gap_classifier_keeps_known_non_engine_gaps_quiet() {
        assert!(native_cuda_gap_is_expected(true, None));
        assert!(native_cuda_gap_is_expected(
            false,
            Some("native codegen supports strategy programs only")
        ));
        assert!(!native_cuda_gap_is_expected(
            false,
            Some("GPU IR boundary rejected program contract")
        ));
    }

    #[test]
    fn input_schema_projects_program_inputs() {
        let source = r#"//@version=5
strategy("Schema Smoke")
length = input.int(14, "Length", minval = 1)
enabled = input.bool(true, "Enabled")
"#;
        let compile_output = pine_compiler::compile(source, CompilerConfig::default())
            .expect("strategy with inputs should compile");

        let schema = input_schema_from_program(&compile_output.program);

        assert_eq!(schema.len(), 2);
        assert_eq!(schema[0].title, "Length");
        assert_eq!(schema[0].default_value, serde_json::json!(14));
        assert_eq!(schema[0].min, Some(1.0));
        assert_eq!(schema[1].title, "Enabled");
        assert_eq!(schema[1].default_value, serde_json::json!(true));
    }
}
