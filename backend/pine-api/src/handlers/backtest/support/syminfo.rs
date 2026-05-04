pub use crate::services::syminfo::build_syminfo;

pub(in crate::handlers::backtest) fn round_to_mintick(value: f64, mintick: Option<f64>) -> f64 {
    if let Some(step) = mintick {
        if step.is_finite() && step > 0.0 && value.is_finite() {
            let rounded = (value / step).round() * step;
            return if rounded.abs() < 1e-12 { 0.0 } else { rounded };
        }
    }
    value
}

fn trade_notional(entry_price: f64, qty: f64) -> f64 {
    entry_price.abs() * qty.abs()
}

pub(in crate::handlers::backtest) fn trade_percent_of_notional(
    amount: f64,
    entry_price: f64,
    qty: f64,
) -> f64 {
    let notional = trade_notional(entry_price, qty);
    if notional > 1e-12 {
        (amount / notional) * 100.0
    } else {
        0.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_syminfo_sets_crypto_pointvalue() {
        let info = build_syminfo("BINANCE:SOLUSDT", "1w", None);
        assert_eq!(info.pointvalue, Some(1.0));
    }
}
