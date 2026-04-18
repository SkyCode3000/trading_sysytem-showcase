use super::timeframes::{map_minutes_interval, normalize_binance_interval};
use super::*;

impl RuntimeDataProvider {
    pub(super) fn normalize_symbol(&self, raw: &str) -> String {
        let mut value = raw.trim();
        for ch in ['#', '$', '^', '~', '@'] {
            if let Some(idx) = value.find(ch) {
                value = &value[..idx];
                break;
            }
        }
        if let Some((_exchange, symbol)) = value.split_once(':') {
            return symbol.to_string();
        }
        value.to_string()
    }

    pub(super) fn extract_exchange(&self, raw: &str) -> String {
        raw.trim()
            .split_once(':')
            .map(|(exchange, _)| exchange.to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_EXCHANGE_PREFIX.to_string())
    }

    pub(super) fn map_timeframe(&self, raw: &str) -> Option<String> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return None;
        }
        if trimmed.ends_with('T') || trimmed.ends_with('t') {
            return Some(trimmed.to_uppercase());
        }
        if trimmed.ends_with('S') || trimmed.ends_with('s') {
            return None;
        }
        if let Some(normalized) = normalize_binance_interval(trimmed) {
            return Some(normalized);
        }
        let last = trimmed.chars().last().unwrap_or('0');
        if last.is_ascii_digit() {
            let minutes = trimmed.parse::<i64>().ok()?;
            return map_minutes_interval(minutes);
        }
        let number = &trimmed[..trimmed.len().saturating_sub(1)];
        let multiplier = if number.is_empty() {
            1
        } else {
            number.parse::<i64>().ok()?
        };
        match last {
            'D' | 'd' => match multiplier {
                1 => Some("1d".to_string()),
                3 => Some("3d".to_string()),
                _ => None,
            },
            'W' | 'w' => (multiplier == 1).then_some("1w".to_string()),
            'M' => (multiplier == 1).then_some("1M".to_string()),
            'H' | 'h' => map_minutes_interval(multiplier * 60),
            _ => None,
        }
    }

    pub(super) fn syminfo_from_metadata(&self, raw_symbol: &str, meta: SymbolMetadata) -> Syminfo {
        let exchange = self.extract_exchange(raw_symbol);
        let symbol = self.normalize_symbol(raw_symbol);
        let mut info = Syminfo::default();
        info.prefix = Some(exchange.clone());
        info.ticker = Some(symbol.clone());
        info.tickerid = Some(format!("{exchange}:{symbol}"));
        info.main_tickerid = info.tickerid.clone();
        info.basecurrency = meta.basecurrency.clone();
        info.currency = meta.currency.clone();
        info.timezone = meta.timezone.clone();
        info.mintick = meta.mintick;
        info.pricescale = meta.pricescale;
        info.minmove = meta.minmove;
        info.mincontract = meta.qty_step.or(meta.min_qty);
        info.pointvalue = Some(1.0);
        if let (Some(base), Some(quote)) = (meta.basecurrency, meta.currency) {
            info.description = Some(format!("{base} / {quote}"));
            info.symbol_type = Some("crypto".to_string());
            info.volumetype = Some("base".to_string());
        }
        info
    }
}
