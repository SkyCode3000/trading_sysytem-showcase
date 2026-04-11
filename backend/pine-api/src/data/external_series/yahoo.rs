use super::*;

pub(in crate::data) struct YahooEvents {
    pub(in crate::data) dividends: Vec<DividendData>,
    pub(in crate::data) splits: Vec<SplitData>,
}

pub(in crate::data) fn yahoo_symbol(raw: &str) -> String {
    let symbol = normalize_external_symbol(raw).to_uppercase();
    if symbol.contains('-') || symbol.ends_with("=X") {
        return symbol;
    }
    if symbol.len() == 6 && symbol.chars().all(|c| c.is_ascii_alphabetic()) {
        return format!("{symbol}=X");
    }
    for quote in ["USDT", "USDC", "BUSD", "USD"] {
        if symbol.ends_with(quote) && symbol.len() > quote.len() {
            let base = &symbol[..symbol.len() - quote.len()];
            let mapped_quote = if quote == "USD" { "USD" } else { "USD" };
            return format!("{base}-{mapped_quote}");
        }
    }
    symbol
}
