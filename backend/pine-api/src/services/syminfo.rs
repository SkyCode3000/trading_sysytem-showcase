use crate::data::SymbolMetadata;
use pine_runtime::Syminfo;

const DEFAULT_EXCHANGE_PREFIX: &str = "BINANCE";

fn is_us_stock_like_exchange(exchange: &str) -> bool {
    matches!(
        exchange.to_ascii_uppercase().as_str(),
        "AMEX"
            | "ARCA"
            | "BATS"
            | "CBOE"
            | "NASDAQ"
            | "NYSE"
            | "NYSEARCA"
            | "OTC"
            | "OTCQB"
            | "OTCQX"
    )
}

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
    let stock_like = is_us_stock_like_exchange(&exchange);
    let basecurrency = metadata.and_then(|meta| meta.basecurrency.clone());
    let currency = metadata
        .and_then(|meta| meta.currency.clone())
        .or_else(|| stock_like.then(|| "USD".to_string()));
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
        symbol_type: Some(if stock_like { "stock" } else { "crypto" }.to_string()),
        volumetype: Some("base".to_string()),
        timezone,
        mintick: metadata.and_then(|meta| meta.mintick),
        pricescale: metadata.and_then(|meta| meta.pricescale),
        minmove: metadata.and_then(|meta| meta.minmove),
        mincontract: metadata
            .and_then(|meta| meta.qty_step.or(meta.min_qty))
            .or_else(|| stock_like.then_some(1.0)),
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

    #[test]
    fn build_syminfo_sets_stock_defaults_for_us_equities() {
        let info = build_syminfo("AMEX:SPY", "D", None);

        assert_eq!(info.symbol_type.as_deref(), Some("stock"));
        assert_eq!(info.currency.as_deref(), Some("USD"));
        assert_eq!(info.mincontract, Some(1.0));
    }

    #[test]
    fn build_syminfo_keeps_crypto_fractional_contracts_without_metadata() {
        let info = build_syminfo("BINANCE:SOLUSDT", "1w", None);

        assert_eq!(info.symbol_type.as_deref(), Some("crypto"));
        assert_eq!(info.mincontract, None);
    }
}
