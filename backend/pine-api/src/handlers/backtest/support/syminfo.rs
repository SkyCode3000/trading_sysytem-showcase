use super::*;

const DEFAULT_EXCHANGE_PREFIX: &str = "BINANCE";

fn split_symbol_parts(raw: &str) -> (String, String) {
    let mut trimmed = raw.trim();
    if trimmed.is_empty() {
        return (DEFAULT_EXCHANGE_PREFIX.to_string(), String::new());
    }
    for ch in ['#', '$', '^', '~', '@'] {
        if let Some(idx) = trimmed.find(ch) {
            trimmed = &trimmed[..idx];
            break;
        }
    }
    if let Some((exchange, symbol)) = trimmed.split_once(':') {
        let exchange = exchange.trim();
        let symbol = symbol.trim();
        let normalized_exchange = if exchange.is_empty() {
            DEFAULT_EXCHANGE_PREFIX.to_string()
        } else {
            exchange.to_string()
        };
        return (normalized_exchange, symbol.to_string());
    }
    (DEFAULT_EXCHANGE_PREFIX.to_string(), trimmed.to_string())
}

pub fn build_syminfo(symbol: &str, timeframe: &str, metadata: Option<&SymbolMetadata>) -> Syminfo {
    let (exchange, symbol) = split_symbol_parts(symbol);
    let basecurrency = metadata.and_then(|meta| meta.basecurrency.clone());
    let currency = metadata.and_then(|meta| meta.currency.clone());
    let timezone = metadata.and_then(|meta| meta.timezone.clone());
    let description = match (&basecurrency, &currency) {
        (Some(base), Some(quote)) => Some(format!("{base} / {quote}")),
        (Some(base), None) => Some(base.clone()),
        _ => None,
    };

    Syminfo {
        prefix: Some(exchange.clone()),
        description,
        ticker: Some(symbol.to_string()),
        root: basecurrency.clone(),
        tickerid: Some(format!("{exchange}:{symbol}")),
        currency,
        basecurrency,
        symbol_type: Some("crypto".to_string()),
        volumetype: Some("base".to_string()),
        timezone,
        mintick: metadata.and_then(|meta| meta.mintick),
        pricescale: metadata.and_then(|meta| meta.pricescale),
        minmove: metadata.and_then(|meta| meta.minmove),
        mincontract: metadata.and_then(|meta| meta.qty_step.or(meta.min_qty)),
        pointvalue: Some(1.0),
        period: Some(timeframe.to_string()),
        ..Syminfo::default()
    }
}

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
