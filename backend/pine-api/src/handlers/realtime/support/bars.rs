use super::*;

pub(in crate::handlers::realtime) fn bar_from_data(data: &BarData) -> Bar {
    Bar {
        time: data.time,
        open: data.open,
        high: data.high,
        low: data.low,
        close: data.close,
        close_time: None,
        volume: data.volume,
    }
}

pub(in crate::handlers::realtime) fn bar_to_data(bar: &Bar) -> BarData {
    BarData {
        time: bar.time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
    }
}

pub(in crate::handlers::realtime) fn apply_execution_model(
    interpreter: &mut Interpreter,
    model: ExecutionModelState,
) {
    if let Some(state) = interpreter.strategy_state_mut() {
        if let Some(slippage_bps) = model.slippage_bps {
            state.slippage = slippage_bps / 10000.0;
        }
        if let Some(fee_bps) = model.fee_bps {
            state.commission_type = pine_ir::program::CommissionType::Percent;
            state.commission = fee_bps / 100.0;
        }
    }
}
