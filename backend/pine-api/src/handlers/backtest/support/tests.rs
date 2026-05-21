use super::hashing::build_result_hash;
use super::*;

#[cfg(test)]
mod run_hash_tests {
    use super::super::super::types::{BacktestExternalBars, ExecutionModel, TimeRange};
    use super::{build_run_hash, BacktestRequest};
    use crate::data::BarData;
    use pine_ir::program::{IrProgram, PineVersion};

    fn sample_program() -> IrProgram {
        let mut program = IrProgram::new(PineVersion::V5);
        program.ir_version = "test-ir".to_string();
        program.builtins_version = "test-builtins".to_string();
        program
    }

    fn sample_request() -> BacktestRequest {
        BacktestRequest {
            client_run_id: None,
            ir_id: "ir-1".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "5".to_string(),
            range: Some(TimeRange { from: 1, to: 2 }),
            bars: None,
            bar_index_offset: None,
            engine: Some("cpu".to_string()),
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: None,
            external_bars: None,
            output: None,
        }
    }

    #[test]
    fn run_hash_changes_when_execution_model_changes() {
        let program = sample_program();
        let base = sample_request();
        let with_fee = BacktestRequest {
            execution_model: Some(ExecutionModel {
                fill: None,
                slippage_bps: None,
                fee_bps: Some(1.0),
            }),
            ..sample_request()
        };

        let base_hash = build_run_hash(&base, &program, "cpu");
        let fee_hash = build_run_hash(&with_fee, &program, "cpu");

        assert_ne!(base_hash, fee_hash);
    }

    #[test]
    fn run_hash_changes_when_external_data_mode_changes() {
        let program = sample_program();
        let base = sample_request();
        let without_external_data = BacktestRequest {
            external_data: Some(false),
            ..sample_request()
        };

        let base_hash = build_run_hash(&base, &program, "cpu");
        let no_external_hash = build_run_hash(&without_external_data, &program, "cpu");

        assert_ne!(base_hash, no_external_hash);
    }

    #[test]
    fn run_hash_changes_when_external_bars_change() {
        let program = sample_program();
        let base = sample_request();
        let with_external_bars = BacktestRequest {
            external_bars: Some(vec![BacktestExternalBars {
                symbol: "BINANCE:BTCUSDT".to_string(),
                timeframe: "1".to_string(),
                bars: vec![BarData {
                    time: 1_700_000_000_000,
                    open: 10.0,
                    high: 12.0,
                    low: 9.0,
                    close: 11.0,
                    volume: 100.0,
                }],
            }]),
            ..sample_request()
        };
        let changed_external_bars = BacktestRequest {
            external_bars: Some(vec![BacktestExternalBars {
                symbol: "BINANCE:BTCUSDT".to_string(),
                timeframe: "1".to_string(),
                bars: vec![BarData {
                    close: 11.5,
                    ..with_external_bars.external_bars.as_ref().unwrap()[0].bars[0].clone()
                }],
            }]),
            ..sample_request()
        };

        let base_hash = build_run_hash(&base, &program, "cpu");
        let external_hash = build_run_hash(&with_external_bars, &program, "cpu");
        let changed_hash = build_run_hash(&changed_external_bars, &program, "cpu");

        assert_ne!(base_hash, external_hash);
        assert_ne!(external_hash, changed_hash);
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::super::super::types::{MetricsResponse, TradeResponse};
    use super::*;

    #[test]
    fn test_json_to_ir_value_accepts_hex_colors() {
        let value = serde_json::json!("#336699");
        let parsed = json_to_ir_value(pine_ir::program::InputType::Color, &value);

        assert_eq!(parsed, Some(pine_ir::IrValue::int(0x336699)));
    }

    #[test]
    fn test_json_to_ir_value_accepts_numeric_time_inputs() {
        let value = serde_json::json!(1700000000000i64);
        let parsed = json_to_ir_value(pine_ir::program::InputType::Time, &value);

        assert_eq!(parsed, Some(pine_ir::IrValue::int(1700000000000)));
    }

    #[test]
    fn test_build_result_hash_is_stable_for_equivalent_maps() {
        let metrics = Some(MetricsResponse {
            net_profit: 1.0,
            net_profit_percent: 0.1,
            gross_profit: 2.0,
            gross_loss: -1.0,
            total_trades: 1,
            winning_trades: 1,
            losing_trades: 0,
            win_rate: 100.0,
            profit_factor: f64::INFINITY,
            max_drawdown: 0.0,
            max_drawdown_percent: 0.0,
            sharpe_ratio: 0.0,
        });
        let trades = vec![TradeResponse {
            entry_bar: 0,
            entry_time: 1,
            entry_price: 10.0,
            entry_equity: 10_000.0,
            exit_bar: 1,
            exit_time: 2,
            exit_price: 11.0,
            qty: 1.0,
            direction: "Long".to_string(),
            pnl: 1.0,
            commission: 0.0,
            entry_id: "Long".to_string(),
            exit_id: Some("Close".to_string()),
            entry_comment: Some("Long".to_string()),
            exit_comment: Some("Close".to_string()),
            max_drawdown: 0.0,
            max_drawdown_percent: 0.0,
            max_runup: 1.0,
            max_runup_percent: 10.0,
            id: "Long".to_string(),
        }];
        let equity = vec![10_000.0, 10_001.0];
        let mut plots_a = HashMap::new();
        plots_a.insert("B".to_string(), vec![Some(2.0), None]);
        plots_a.insert("A".to_string(), vec![Some(1.0), Some(1.5)]);
        let mut plots_b = HashMap::new();
        plots_b.insert("A".to_string(), vec![Some(1.0), Some(1.5)]);
        plots_b.insert("B".to_string(), vec![Some(2.0), None]);

        let mut colors_a = HashMap::new();
        colors_a.insert("B".to_string(), vec![Some(0xFF00FF00), None]);
        colors_a.insert("A".to_string(), vec![None, Some(0xFFFF0000)]);
        let mut colors_b = HashMap::new();
        colors_b.insert("A".to_string(), vec![None, Some(0xFFFF0000)]);
        colors_b.insert("B".to_string(), vec![Some(0xFF00FF00), None]);

        let plot_defs = vec![pine_runtime::plots::PlotDef {
            id: "plot_0".to_string(),
            title: "A".to_string(),
            plot_type: pine_runtime::plots::PlotType::Line,
            color: Some(0xFFFF0000),
            linewidth: 1,
            style: pine_runtime::plots::PlotStyle::Solid,
            trackprice: false,
            histbase: None,
            offset: 0,
            join: None,
            editable: None,
            show_last: None,
            display: None,
            format: None,
            precision: None,
            force_overlay: None,
            style_code: None,
            location: None,
            shape: None,
            size: None,
            text: None,
            textcolor: None,
            minheight: None,
            maxheight: None,
        }];

        let hash_a = build_result_hash(
            metrics.as_ref(),
            &trades,
            &equity,
            &plots_a,
            &colors_a,
            &plot_defs,
        );
        let hash_b = build_result_hash(
            metrics.as_ref(),
            &trades,
            &equity,
            &plots_b,
            &colors_b,
            &plot_defs,
        );
        assert_eq!(hash_a, hash_b);
    }
}
