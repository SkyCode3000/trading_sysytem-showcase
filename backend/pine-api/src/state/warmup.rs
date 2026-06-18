use super::*;

const RUNTIME_WARMUP_CODE: &str = r#"//@version=5
strategy("__warmup__", overlay=true)
ma = ta.sma(close, 14)
if ta.crossover(close, ma)
    strategy.entry("L", strategy.long)
if ta.crossunder(close, ma)
    strategy.close("L")
plot(close)
"#;
const GPU_FAST_WARMUP_CONFIGS: usize = 1_024;

fn env_flag_enabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .as_deref()
            .map(|value| value.trim().to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

pub(super) async fn warm_runtime_engine(state: &AppState) {
    if !env_flag_enabled("PINE_ENABLE_RUNTIME_WARMUP") {
        return;
    }
    if env_flag_enabled("PINE_SKIP_RUNTIME_WARMUP") {
        return;
    }

    let compiler = state.compiler_config();
    let config = CompilerConfig {
        pine_version: PineVersion::V5,
        strict_mode: compiler.strict_mode,
        dynamic_requests: false,
        max_lookback: compiler.max_lookback as u32,
        library_paths: compiler.library_paths.clone(),
        library_sources: Default::default(),
        source_path: None,
        specialize_default_inputs: false,
    };

    let cached = match compile_cached(state, RUNTIME_WARMUP_CODE, &config).await {
        Ok(cached) => cached,
        Err(err) => {
            warn!("Runtime warm-up compile failed: {}", err);
            return;
        }
    };

    let program = cached.program;
    let mut bars = Vec::with_capacity(256);
    let mut price = 100.0;
    for i in 0..256 {
        let drift = ((i % 17) as f64 - 8.0) * 0.07;
        let open = price;
        let close = price + drift;
        let high = open.max(close) + 0.12;
        let low = open.min(close) - 0.12;
        bars.push(Bar {
            time: 1_700_000_000_000 + (i as i64) * 60_000,
            open,
            high,
            low,
            close,
            close_time: None,
            volume: 1_000.0 + i as f64,
        });
        price = close;
    }

    warm_gpu_fast_runtime(&program, &bars);

    let mut interpreter = Interpreter::new(program);

    if let Err(err) = interpreter.run(&bars) {
        warn!("Runtime warm-up execute failed: {}", err);
    }
}

fn warm_gpu_fast_runtime(program: &IrProgram, bars: &[Bar]) {
    if !pine_gpu::is_cuda_available() {
        return;
    }

    let mut data_cache = HashMap::new();
    data_cache.insert(("__warmup__".to_string(), "1m".to_string()), bars.to_vec());
    let combination_plan = pine_gpu::CudaOptimizerCombinationPlan {
        param_values: Vec::new(),
        total: GPU_FAST_WARMUP_CONFIGS,
    };
    let fast_config = pine_gpu::CudaFastOptimizeConfig {
        sort_metric: pine_gpu::CudaOptimizerSortMetric::TotalReturn,
        shortlist_size: 8,
        result_limit: 1,
        exact_candidate_limit: None,
    };

    if let Err(err) =
        pine_gpu::run_strategy_grid_optimize_fast_with_combination_plan_range_with_options(
            program,
            &data_cache,
            &combination_plan,
            0,
            GPU_FAST_WARMUP_CONFIGS,
            &fast_config,
            &pine_gpu::StrategyRunOptions::fast(),
        )
    {
        warn!("GPU fast runtime warm-up failed: {}", err);
    }
}
