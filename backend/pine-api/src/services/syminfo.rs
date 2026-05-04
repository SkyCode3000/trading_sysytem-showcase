use crate::data::SymbolMetadata;
use pine_runtime::Syminfo;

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_syminfo_sets_crypto_pointvalue() {
        let info = build_syminfo("BINANCE:SOLUSDT", "1w", None);
        assert_eq!(info.pointvalue, Some(1.0));
    }
}
