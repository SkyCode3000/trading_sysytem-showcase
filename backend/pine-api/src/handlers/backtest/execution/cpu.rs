use crate::performance::PerformanceStageResponse;
use pine_runtime::data_provider::{DataProvider as RuntimeDataProviderTrait, NoOpDataProvider};
use pine_runtime::{
    interpreter::{Bar, ExecutionOutputPolicy},
    Syminfo,
};

use super::projection::{project_metrics, project_trades};
use super::*;

#[allow(clippy::too_many_arguments)]
pub(super) async fn run_cpu_backtest(
    state: &AppState,
    req: &BacktestRequest,
    program: IrProgram,
    bars: &[Bar],
    syminfo: Syminfo,
    mintick: Option<f64>,
    include_alerts: bool,
    include_logs: bool,
    include_visuals: bool,
    run_id: String,
    run_hash: String,
    engine_attempted: Option<String>,
    engine_fallback_reason: Option<String>,
    mut api_stages: Vec<PerformanceStageResponse>,
) -> Result<BacktestResponse, ApiError> {
    let pine_version = format!("{:?}", program.pine_version);
    let ir_version = program.ir_version.clone();
    let builtins_version = program.builtins_version.clone();
    let input_values = req
        .inputs
        .as_ref()
        .and_then(|v| v.as_object())
        .map(|inputs| {
            program
                .inputs
                .iter()
                .filter_map(|input| {
                    inputs.get(&input.id).and_then(|val| {
                        json_to_ir_value(input.param_type, val)
                            .map(|ir_val| (input.id.clone(), ir_val))
                    })
                })
                .collect::<Vec<_>>()
        });

    let stage_started = Instant::now();
    let mut interpreter = Interpreter::new(program);
    api_stages.push(elapsed_stage("interpreter_new", stage_started));

    let stage_started = Instant::now();
    let data_provider: Arc<dyn RuntimeDataProviderTrait> =
        if let Some(provider) = FrozenExternalBarsProvider::from_request(req) {
            Arc::new(provider)
        } else if req.use_external_data() {
            Arc::new(RuntimeDataProvider::new(state.data_provider().clone()))
        } else {
            Arc::new(NoOpDataProvider)
        };
    interpreter.set_data_provider(data_provider);
    api_stages.push(elapsed_stage("interpreter_provider", stage_started));

    let stage_started = Instant::now();
    interpreter.set_syminfo(syminfo.clone());
    if let Some(offset) = req.bar_index_offset {
        interpreter.set_bar_index_offset(offset);
    }
    interpreter.set_logs_enabled(include_logs);
    if !include_visuals && !include_alerts {
        interpreter.set_output_policy(ExecutionOutputPolicy::MetricsOnly);
    }
    api_stages.push(elapsed_stage("interpreter_syminfo", stage_started));

    let stage_started = Instant::now();
    apply_inputs_and_execution_model(&mut interpreter, req, input_values);
    api_stages.push(elapsed_stage("input_and_exec_config", stage_started));

    let stage_started = Instant::now();
    let is_realtime = req.realtime;
    let result = tokio::task::block_in_place(|| {
        if is_realtime {
            interpreter.run_realtime(bars)
        } else {
            interpreter.run(bars)
        }
    })
    .map_err(ApiError::from)?;
    api_stages.push(elapsed_stage("interpreter_run", stage_started));

    let stage_started = Instant::now();
    let compile_perf = state.get_compile_perf(&req.ir_id).await;
    api_stages.push(elapsed_stage("compile_perf_lookup", stage_started));
    let metrics = result.metrics.map(project_metrics);
    let trades = project_trades(result.trades, mintick);
    let result_hash = None;
    api_stages.push(elapsed_stage("result_projection", stage_started));

    let performance = Some(PerformanceResponse {
        compile: compile_perf
            .as_ref()
            .map(|perf| compile_performance_response(perf, false)),
        runtime: Some(runtime_performance_response(
            &result.performance,
            Some(result.performance.bars_out),
            api_stages,
        )),
    });

    Ok(BacktestResponse {
        run_id,
        run_hash,
        result_hash,
        engine_version: env!("CARGO_PKG_VERSION").to_string(),
        engine_semantics_version: ENGINE_SEMANTICS_VERSION.to_string(),
        pine_version,
        ir_version,
        builtins_version,
        engine_used: "cpu".to_string(),
        syminfo,
        engine_attempted,
        engine_fallback_reason,
        metrics,
        trades,
        equity_curve: result.equity_curve,
        plots: if include_visuals {
            result.plots
        } else {
            std::collections::HashMap::new()
        },
        table_plots: if include_visuals {
            result.table_plots
        } else {
            std::collections::HashMap::new()
        },
        table_plot_order: if include_visuals {
            result.table_plot_order
        } else {
            Vec::new()
        },
        plot_colors: if include_visuals {
            result.plot_colors
        } else {
            std::collections::HashMap::new()
        },
        hlines: if include_visuals {
            result.hlines
        } else {
            Vec::new()
        },
        fills: if include_visuals {
            result.fills
        } else {
            Vec::new()
        },
        bgcolors: if include_visuals {
            result.bgcolors
        } else {
            Vec::new()
        },
        barcolors: if include_visuals {
            result.barcolors
        } else {
            Vec::new()
        },
        plot_candles: if include_visuals {
            result.plot_candles
        } else {
            Vec::new()
        },
        plot_bars: if include_visuals {
            result.plot_bars
        } else {
            Vec::new()
        },
        plot_definitions: if include_visuals {
            result.plot_definitions
        } else {
            Vec::new()
        },
        logs: if include_logs {
            result.logs
        } else {
            Vec::new()
        },
        log_entries: if include_logs {
            result.log_entries
        } else {
            Vec::new()
        },
        lines: if include_visuals {
            result.lines
        } else {
            Vec::new()
        },
        labels: if include_visuals {
            result.labels
        } else {
            Vec::new()
        },
        boxes: if include_visuals {
            result.boxes
        } else {
            Vec::new()
        },
        tables: if include_visuals {
            result.tables
        } else {
            Vec::new()
        },
        polylines: if include_visuals {
            result.polylines
        } else {
            Vec::new()
        },
        linefills: if include_visuals {
            result.linefills
        } else {
            Vec::new()
        },
        alerts: if include_alerts {
            result.alerts
        } else {
            Vec::new()
        },
        alert_definitions: if include_alerts {
            result.alert_definitions
        } else {
            Vec::new()
        },
        alert_conditions: if include_alerts {
            result.alert_conditions
        } else {
            Vec::new()
        },
        performance,
    })
}

fn apply_inputs_and_execution_model(
    interpreter: &mut Interpreter,
    req: &BacktestRequest,
    input_values: Option<Vec<(String, pine_ir::IrValue)>>,
) {
    if let Some(input_values) = input_values {
        for (input_id, ir_val) in input_values {
            interpreter.set_input(&input_id, ir_val);
        }
    }

    if let Some(exec) = &req.execution_model {
        if let Some(state) = interpreter.strategy_state_mut() {
            if let Some(slippage_bps) = exec.slippage_bps {
                state.slippage = slippage_bps / 10000.0;
            }
            if let Some(fee_bps) = exec.fee_bps {
                state.commission_type = pine_ir::program::CommissionType::Percent;
                state.commission = fee_bps / 100.0;
            }
        }
    }
}
