//! Performance response helpers.

use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

use pine_compiler::CompilePerformance;
use pine_runtime::interpreter::ExecutionPerformance;

fn nanos_to_ms(nanos: u128) -> f64 {
    (nanos as f64) / 1_000_000.0
}

fn duration_to_ms(duration: Duration) -> f64 {
    duration.as_secs_f64() * 1000.0
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PerformanceStageResponse {
    pub name: String,
    pub duration_ms: f64,
}

impl PerformanceStageResponse {
    pub fn from_duration(name: impl Into<String>, duration: Duration) -> Self {
        Self {
            name: name.into(),
            duration_ms: duration_to_ms(duration),
        }
    }

    pub fn from_nanos(name: impl Into<String>, duration_ns: u128) -> Self {
        Self {
            name: name.into(),
            duration_ms: nanos_to_ms(duration_ns),
        }
    }

    pub fn elapsed(name: impl Into<String>, started_at: Instant) -> Self {
        Self::from_duration(name, started_at.elapsed())
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CompileCountsResponse {
    pub tokens: usize,
    pub inputs: usize,
    pub instructions: usize,
    pub functions: usize,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CompilePerformanceResponse {
    pub total_ms: f64,
    pub stages: Vec<PerformanceStageResponse>,
    pub counts: CompileCountsResponse,
    pub from_cache: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RuntimePerformanceResponse {
    pub total_ms: f64,
    pub setup_ms: f64,
    pub reconstruct_ms: f64,
    pub transform_ms: f64,
    pub execute_ms: f64,
    pub plot_ms: f64,
    pub equity_ms: f64,
    pub finalize_ms: f64,
    pub table_builtin_ms: f64,
    pub request_lower_tf_ms: f64,
    pub instr_load_ms: f64,
    pub instr_load_const_ms: f64,
    pub instr_load_ohlcv_ms: f64,
    pub instr_load_var_ms: f64,
    pub instr_load_var_to_reg_ms: f64,
    pub instr_load_var_to_reg_float_ms: f64,
    pub instr_load_var_to_reg_int_ms: f64,
    pub instr_load_var_to_reg_bool_ms: f64,
    pub instr_load_var_to_reg_string_ms: f64,
    pub instr_load_var_to_reg_other_ms: f64,
    pub instr_load_reg_to_var_ms: f64,
    pub instr_load_reg_move_ms: f64,
    pub instr_load_reg_move_float_ms: f64,
    pub instr_load_reg_move_int_ms: f64,
    pub instr_load_reg_move_bool_ms: f64,
    pub instr_load_reg_move_string_ms: f64,
    pub instr_load_reg_move_other_ms: f64,
    pub instr_load_index_ms: f64,
    pub instr_arithmetic_ms: f64,
    pub instr_comparison_ms: f64,
    pub instr_logical_ms: f64,
    pub instr_control_ms: f64,
    pub instr_call_ms: f64,
    pub instr_call_user_ms: f64,
    pub instr_call_core_ms: f64,
    pub instr_call_ta_ms: f64,
    pub instr_call_math_ms: f64,
    pub instr_call_array_ms: f64,
    pub instr_call_array_get_ms: f64,
    pub instr_call_array_set_ms: f64,
    pub instr_call_array_push_ms: f64,
    pub instr_call_array_other_ms: f64,
    pub instr_call_request_ms: f64,
    pub instr_call_strategy_ms: f64,
    pub instr_call_plot_drawing_ms: f64,
    pub instr_call_time_ms: f64,
    pub instr_call_string_ms: f64,
    pub instr_call_other_ms: f64,
    pub instr_strategy_ms: f64,
    pub instr_misc_ms: f64,
    pub bars_in: usize,
    pub bars_out: usize,
    pub bars: usize,
    pub bars_processed_total: usize,
    pub is_realtime: bool,
    pub avg_bar_ms: f64,
    pub bars_per_sec: f64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub api_stages: Vec<PerformanceStageResponse>,
    pub api_overhead_ms: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PerformanceResponse {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compile: Option<CompilePerformanceResponse>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime: Option<RuntimePerformanceResponse>,
}

pub(crate) fn elapsed_stage(
    name: impl Into<String>,
    started_at: Instant,
) -> PerformanceStageResponse {
    PerformanceStageResponse::elapsed(name, started_at)
}

pub(crate) fn record_elapsed_stage(
    stages: &mut Vec<PerformanceStageResponse>,
    name: impl Into<String>,
    started_at: Instant,
) {
    stages.push(elapsed_stage(name, started_at));
}

pub fn performance_response_if_present(
    compile: Option<CompilePerformanceResponse>,
    runtime: Option<RuntimePerformanceResponse>,
) -> Option<PerformanceResponse> {
    if compile.is_none() && runtime.is_none() {
        None
    } else {
        Some(PerformanceResponse { compile, runtime })
    }
}

pub fn compile_performance_response(
    perf: &CompilePerformance,
    from_cache: bool,
) -> CompilePerformanceResponse {
    let stages = perf
        .stages
        .iter()
        .map(|stage| PerformanceStageResponse::from_nanos(&stage.name, stage.duration_ns))
        .collect::<Vec<_>>();
    let total_ms = nanos_to_ms(perf.total_ns);
    tracing::debug!(
        target: "pine_api::performance",
        total_ms,
        stage_count = stages.len(),
        from_cache,
        tokens = perf.counts.tokens,
        inputs = perf.counts.inputs,
        instructions = perf.counts.instructions,
        functions = perf.counts.functions,
        "compile performance response"
    );

    CompilePerformanceResponse {
        total_ms,
        stages,
        counts: CompileCountsResponse {
            tokens: perf.counts.tokens,
            inputs: perf.counts.inputs,
            instructions: perf.counts.instructions,
            functions: perf.counts.functions,
        },
        from_cache,
    }
}

pub fn runtime_performance_response(
    perf: &ExecutionPerformance,
    processed_total: Option<usize>,
    api_stages: Vec<PerformanceStageResponse>,
) -> RuntimePerformanceResponse {
    let total_ms = duration_to_ms(perf.total);
    let bars = perf.bars_out;
    let bars_processed_total = processed_total.unwrap_or(bars);
    let avg_bar_ms = if bars > 0 {
        total_ms / bars as f64
    } else {
        0.0
    };
    let bars_per_sec = if total_ms > 0.0 {
        (bars as f64) / (total_ms / 1000.0)
    } else {
        0.0
    };
    let api_overhead_ms = api_stages.iter().map(|stage| stage.duration_ms).sum();
    let api_stage_count = api_stages.len();
    tracing::debug!(
        target: "pine_api::performance",
        total_ms,
        bars,
        bars_processed_total,
        avg_bar_ms,
        bars_per_sec,
        api_overhead_ms,
        api_stage_count,
        is_realtime = perf.is_realtime,
        "runtime performance response"
    );

    RuntimePerformanceResponse {
        total_ms,
        setup_ms: duration_to_ms(perf.setup),
        reconstruct_ms: duration_to_ms(perf.reconstruct),
        transform_ms: duration_to_ms(perf.transform),
        execute_ms: duration_to_ms(perf.execute),
        plot_ms: duration_to_ms(perf.plot_collect),
        equity_ms: duration_to_ms(perf.equity_calc),
        finalize_ms: duration_to_ms(perf.finalize),
        table_builtin_ms: duration_to_ms(perf.table_builtin),
        request_lower_tf_ms: duration_to_ms(perf.request_lower_tf),
        instr_load_ms: duration_to_ms(perf.instr_load),
        instr_load_const_ms: duration_to_ms(perf.instr_load_const),
        instr_load_ohlcv_ms: duration_to_ms(perf.instr_load_ohlcv),
        instr_load_var_ms: duration_to_ms(perf.instr_load_var),
        instr_load_var_to_reg_ms: duration_to_ms(perf.instr_load_var_to_reg),
        instr_load_var_to_reg_float_ms: duration_to_ms(perf.instr_load_var_to_reg_float),
        instr_load_var_to_reg_int_ms: duration_to_ms(perf.instr_load_var_to_reg_int),
        instr_load_var_to_reg_bool_ms: duration_to_ms(perf.instr_load_var_to_reg_bool),
        instr_load_var_to_reg_string_ms: duration_to_ms(perf.instr_load_var_to_reg_string),
        instr_load_var_to_reg_other_ms: duration_to_ms(perf.instr_load_var_to_reg_other),
        instr_load_reg_to_var_ms: duration_to_ms(perf.instr_load_reg_to_var),
        instr_load_reg_move_ms: duration_to_ms(perf.instr_load_reg_move),
        instr_load_reg_move_float_ms: duration_to_ms(perf.instr_load_reg_move_float),
        instr_load_reg_move_int_ms: duration_to_ms(perf.instr_load_reg_move_int),
        instr_load_reg_move_bool_ms: duration_to_ms(perf.instr_load_reg_move_bool),
        instr_load_reg_move_string_ms: duration_to_ms(perf.instr_load_reg_move_string),
        instr_load_reg_move_other_ms: duration_to_ms(perf.instr_load_reg_move_other),
        instr_load_index_ms: duration_to_ms(perf.instr_load_index),
        instr_arithmetic_ms: duration_to_ms(perf.instr_arithmetic),
        instr_comparison_ms: duration_to_ms(perf.instr_comparison),
        instr_logical_ms: duration_to_ms(perf.instr_logical),
        instr_control_ms: duration_to_ms(perf.instr_control),
        instr_call_ms: duration_to_ms(perf.instr_call),
        instr_call_user_ms: duration_to_ms(perf.instr_call_user),
        instr_call_core_ms: duration_to_ms(perf.instr_call_core),
        instr_call_ta_ms: duration_to_ms(perf.instr_call_ta),
        instr_call_math_ms: duration_to_ms(perf.instr_call_math),
        instr_call_array_ms: duration_to_ms(perf.instr_call_array),
        instr_call_array_get_ms: duration_to_ms(perf.instr_call_array_get),
        instr_call_array_set_ms: duration_to_ms(perf.instr_call_array_set),
        instr_call_array_push_ms: duration_to_ms(perf.instr_call_array_push),
        instr_call_array_other_ms: duration_to_ms(perf.instr_call_array_other),
        instr_call_request_ms: duration_to_ms(perf.instr_call_request),
        instr_call_strategy_ms: duration_to_ms(perf.instr_call_strategy),
        instr_call_plot_drawing_ms: duration_to_ms(perf.instr_call_plot_drawing),
        instr_call_time_ms: duration_to_ms(perf.instr_call_time),
        instr_call_string_ms: duration_to_ms(perf.instr_call_string),
        instr_call_other_ms: duration_to_ms(perf.instr_call_other),
        instr_strategy_ms: duration_to_ms(perf.instr_strategy),
        instr_misc_ms: duration_to_ms(perf.instr_misc),
        bars_in: perf.bars_in,
        bars_out: perf.bars_out,
        bars,
        bars_processed_total,
        is_realtime: perf.is_realtime,
        avg_bar_ms,
        bars_per_sec,
        api_stages,
        api_overhead_ms,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stage_from_duration_uses_milliseconds() {
        let stage =
            PerformanceStageResponse::from_duration("cache_lookup", Duration::from_micros(2_500));

        assert_eq!(stage.name, "cache_lookup");
        assert!((stage.duration_ms - 2.5).abs() < f64::EPSILON);
    }

    #[test]
    fn stage_from_nanos_uses_milliseconds() {
        let stage = PerformanceStageResponse::from_nanos("compile", 1_250_000);

        assert_eq!(stage.name, "compile");
        assert!((stage.duration_ms - 1.25).abs() < f64::EPSILON);
    }

    #[test]
    fn performance_response_is_skipped_when_empty() {
        assert!(performance_response_if_present(None, None).is_none());
    }
}
