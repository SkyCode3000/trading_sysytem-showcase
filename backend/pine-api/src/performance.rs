//! Performance response helpers.

use serde::Serialize;
use std::time::Duration;

use pine_compiler::CompilePerformance;
use pine_runtime::interpreter::ExecutionPerformance;

fn nanos_to_ms(nanos: u128) -> f64 {
    (nanos as f64) / 1_000_000.0
}

fn duration_to_ms(duration: Duration) -> f64 {
    duration.as_secs_f64() * 1000.0
}

#[derive(Debug, Serialize, Clone)]
pub struct PerformanceStageResponse {
    pub name: String,
    pub duration_ms: f64,
}

#[derive(Debug, Serialize, Clone)]
pub struct CompileCountsResponse {
    pub tokens: usize,
    pub inputs: usize,
    pub instructions: usize,
    pub functions: usize,
}

#[derive(Debug, Serialize, Clone)]
pub struct CompilePerformanceResponse {
    pub total_ms: f64,
    pub stages: Vec<PerformanceStageResponse>,
    pub counts: CompileCountsResponse,
    pub from_cache: bool,
}

#[derive(Debug, Serialize, Clone)]
pub struct RuntimePerformanceResponse {
    pub total_ms: f64,
    pub setup_ms: f64,
    pub reconstruct_ms: f64,
    pub transform_ms: f64,
    pub execute_ms: f64,
    pub plot_ms: f64,
    pub equity_ms: f64,
    pub finalize_ms: f64,
    pub bars_in: usize,
    pub bars_out: usize,
    pub bars: usize,
    pub bars_processed_total: usize,
    pub is_realtime: bool,
    pub avg_bar_ms: f64,
    pub bars_per_sec: f64,
}

#[derive(Debug, Serialize, Clone)]
pub struct PerformanceResponse {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compile: Option<CompilePerformanceResponse>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runtime: Option<RuntimePerformanceResponse>,
}

pub fn compile_performance_response(
    perf: &CompilePerformance,
    from_cache: bool,
) -> CompilePerformanceResponse {
    let stages = perf
        .stages
        .iter()
        .map(|stage| PerformanceStageResponse {
            name: stage.name.clone(),
            duration_ms: nanos_to_ms(stage.duration_ns),
        })
        .collect();
    CompilePerformanceResponse {
        total_ms: nanos_to_ms(perf.total_ns),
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
    RuntimePerformanceResponse {
        total_ms,
        setup_ms: duration_to_ms(perf.setup),
        reconstruct_ms: duration_to_ms(perf.reconstruct),
        transform_ms: duration_to_ms(perf.transform),
        execute_ms: duration_to_ms(perf.execute),
        plot_ms: duration_to_ms(perf.plot_collect),
        equity_ms: duration_to_ms(perf.equity_calc),
        finalize_ms: duration_to_ms(perf.finalize),
        bars_in: perf.bars_in,
        bars_out: perf.bars_out,
        bars,
        bars_processed_total,
        is_realtime: perf.is_realtime,
        avg_bar_ms,
        bars_per_sec,
    }
}
