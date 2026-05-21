use super::*;

pub(in crate::paper_trade) fn max_affordable_qty(balance: f64, price: f64, fee_bps: f64) -> f64 {
    if balance <= 0.0 || price <= 0.0 {
        return 0.0;
    }
    let fee_multiplier = 1.0 + fee_bps / 10000.0;
    balance / (price * fee_multiplier)
}

pub(in crate::paper_trade) fn apply_execution_costs_with_tick(
    price: f64,
    side: PaperSide,
    adverse_bps: f64,
    mintick: Option<f64>,
) -> f64 {
    let factor = sanitize_bps(adverse_bps) / 10000.0;
    let adjusted = if factor <= 0.0 {
        price
    } else {
        match side {
            PaperSide::Buy => price * (1.0 + factor),
            PaperSide::Sell => price * (1.0 - factor),
        }
    };
    let rounding = match side {
        PaperSide::Buy => StepRounding::Ceil,
        PaperSide::Sell => StepRounding::Floor,
    };
    if let Some(step) = mintick {
        return round_to_step(adjusted, step, rounding);
    }
    adjusted
}

pub(in crate::paper_trade) enum StepRounding {
    Floor,
    Ceil,
}

pub(in crate::paper_trade) fn round_to_step(value: f64, step: f64, mode: StepRounding) -> f64 {
    if !step.is_finite() || step <= 0.0 || !value.is_finite() {
        return value;
    }
    let scaled = value / step;
    let epsilon = 1e-9;
    let rounded = match mode {
        StepRounding::Floor => (scaled + epsilon).floor(),
        StepRounding::Ceil => (scaled - epsilon).ceil(),
    };
    let result = rounded * step;
    if result.abs() < 1e-12 {
        0.0
    } else {
        result
    }
}

pub(in crate::paper_trade) fn is_multiple_of_step(value: f64, step: f64) -> bool {
    if !step.is_finite() || step <= 0.0 || !value.is_finite() {
        return false;
    }
    let scaled = value / step;
    let rounded = scaled.round();
    let diff = (scaled - rounded).abs();
    diff <= 1e-8
}

pub(in crate::paper_trade) fn compute_commission(price: f64, qty: f64, fee_bps: f64) -> f64 {
    if fee_bps <= 0.0 {
        return 0.0;
    }
    price * qty * (fee_bps / 10000.0)
}

pub(in crate::paper_trade) fn sanitize_bps(value: f64) -> f64 {
    if !value.is_finite() {
        return 0.0;
    }
    value.max(0.0)
}
