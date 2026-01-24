//! Bridge between async API data provider and pine-runtime sync DataProvider.

use std::sync::Arc;

use pine_runtime::data_provider::{
    DataProvider, DataProviderError, DividendData, EarningsData, FinancialData, SecurityRequest,
    SplitData, TimeSeriesData,
};
use pine_runtime::interpreter::Bar;
use pine_runtime::syminfo::Syminfo;
use tokio::runtime::Handle;

use crate::data::{DataError, DataProvider as ApiDataProvider, SymbolMetadata};

const DEFAULT_EXCHANGE_PREFIX: &str = "BINANCE";

#[derive(Clone)]
pub struct RuntimeDataProvider {
    api: ApiDataProvider,
    handle: Handle,
}

impl RuntimeDataProvider {
    pub fn new(api: ApiDataProvider) -> Self {
        Self {
            api,
            handle: Handle::current(),
        }
    }

    fn block_on<T>(&self, fut: impl std::future::Future<Output = Result<T, DataError>>) -> Result<T, DataProviderError> {
        tokio::task::block_in_place(|| self.handle.block_on(fut)).map_err(map_data_error)
    }

    fn normalize_symbol(&self, raw: &str) -> String {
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

    fn extract_exchange(&self, raw: &str) -> String {
        raw.trim()
            .split_once(':')
            .map(|(exchange, _)| exchange.to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_EXCHANGE_PREFIX.to_string())
    }

    fn map_timeframe(&self, raw: &str) -> Option<String> {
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

    fn syminfo_from_metadata(&self, raw_symbol: &str, meta: SymbolMetadata) -> Syminfo {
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
        if let (Some(base), Some(quote)) = (meta.basecurrency, meta.currency) {
            info.description = Some(format!("{base} / {quote}"));
            info.symbol_type = Some("crypto".to_string());
            info.volumetype = Some("base".to_string());
        }
        info
    }
}

impl DataProvider for RuntimeDataProvider {
    fn fetch_bars(&self, request: &SecurityRequest) -> Result<Vec<Bar>, DataProviderError> {
        let symbol = self.normalize_symbol(&request.symbol);
        let timeframe = self
            .map_timeframe(&request.timeframe)
            .ok_or_else(|| DataProviderError::TimeframeNotSupported(request.timeframe.clone()))?;
        let bars = self.block_on(self.api.get_ohlcv(
            &symbol,
            &timeframe,
            request.start_time,
            request.end_time,
            None,
        ))?;
        Ok(bars)
    }

    fn fetch_dividends(
        &self,
        symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> Result<Vec<DividendData>, DataProviderError> {
        let normalized = self.normalize_symbol(symbol);
        self.block_on(self.api.get_dividends(
            &normalized,
            _start_time,
            _end_time,
        ))
    }

    fn fetch_earnings(
        &self,
        symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> Result<Vec<EarningsData>, DataProviderError> {
        let normalized = self.normalize_symbol(symbol);
        self.block_on(self.api.get_earnings(
            &normalized,
            _start_time,
            _end_time,
        ))
    }

    fn fetch_splits(
        &self,
        symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> Result<Vec<SplitData>, DataProviderError> {
        let normalized = self.normalize_symbol(symbol);
        self.block_on(self.api.get_splits(
            &normalized,
            _start_time,
            _end_time,
        ))
    }

    fn fetch_financial(
        &self,
        _symbol: &str,
        _financial_id: &str,
        _period: &str,
    ) -> Result<Vec<FinancialData>, DataProviderError> {
        let normalized = self.normalize_symbol(_symbol);
        self.block_on(self.api.get_financial(
            &normalized,
            _financial_id,
            _period,
        ))
    }

    fn fetch_economic(
        &self,
        _country_code: &str,
        _field: &str,
    ) -> Result<Vec<TimeSeriesData>, DataProviderError> {
        self.block_on(self.api.get_economic(_country_code, _field))
    }

    fn fetch_quandl(
        &self,
        _ticker: &str,
        _index: i64,
    ) -> Result<Vec<TimeSeriesData>, DataProviderError> {
        self.block_on(self.api.get_quandl(_ticker, _index))
    }

    fn fetch_currency_rate(
        &self,
        _from: &str,
        _to: &str,
    ) -> Result<Vec<TimeSeriesData>, DataProviderError> {
        self.block_on(self.api.get_currency_rate(_from, _to))
    }

    fn fetch_seed_bars(&self, _source: &str, _symbol: &str) -> Result<Vec<Bar>, DataProviderError> {
        self.block_on(self.api.get_seed_bars(_source, _symbol))
    }

    fn fetch_syminfo(&self, symbol: &str) -> Result<Syminfo, DataProviderError> {
        let normalized = self.normalize_symbol(symbol);
        let mut info = match self.block_on(self.api.get_symbol_metadata(&normalized)) {
            Ok(meta) => self.syminfo_from_metadata(symbol, meta),
            Err(_) => {
                let exchange = self.extract_exchange(symbol);
                let symbol = self.normalize_symbol(symbol);
                let mut info = Syminfo::default();
                info.prefix = Some(exchange.clone());
                info.ticker = Some(symbol.clone());
                info.tickerid = Some(format!("{exchange}:{symbol}"));
                info.main_tickerid = info.tickerid.clone();
                info
            }
        };
        if let Ok(extra) = self.block_on(self.api.get_syminfo(&normalized)) {
            info.merge_missing(extra);
        }
        Ok(info)
    }

    fn symbol_exists(&self, symbol: &str) -> bool {
        let normalized = self.normalize_symbol(symbol);
        self.block_on(self.api.get_symbol_metadata(&normalized)).is_ok()
    }

    fn supported_timeframes(&self, _symbol: &str) -> Vec<String> {
        supported_timeframes_list()
    }
}

fn map_data_error(err: DataError) -> DataProviderError {
    match err {
        DataError::SymbolNotFound(sym) => DataProviderError::SymbolNotFound(sym),
        DataError::FetchError(msg) => DataProviderError::NetworkError(msg),
        DataError::ApiError { message, .. } => DataProviderError::NetworkError(message),
        DataError::ParseError(msg) => DataProviderError::InvalidRequest(msg),
        DataError::NotConfigured(_) => DataProviderError::NotConfigured,
        DataError::InvalidRequest(msg) => DataProviderError::InvalidRequest(msg),
        DataError::InvalidTimeframe(msg) => DataProviderError::InvalidRequest(msg),
    }
}

pub fn supported_timeframes_list() -> Vec<String> {
    vec![
        "1".to_string(),
        "3".to_string(),
        "5".to_string(),
        "15".to_string(),
        "30".to_string(),
        "60".to_string(),
        "120".to_string(),
        "240".to_string(),
        "360".to_string(),
        "480".to_string(),
        "720".to_string(),
        "1D".to_string(),
        "3D".to_string(),
        "1W".to_string(),
        "1M".to_string(),
        "1T".to_string(),
        "1m".to_string(),
        "3m".to_string(),
        "5m".to_string(),
        "15m".to_string(),
        "30m".to_string(),
        "1h".to_string(),
        "2h".to_string(),
        "4h".to_string(),
        "6h".to_string(),
        "8h".to_string(),
        "12h".to_string(),
        "1d".to_string(),
        "3d".to_string(),
        "1w".to_string(),
    ]
}

fn normalize_binance_interval(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().all(|c| c.is_ascii_digit()) {
        let minutes = trimmed.parse::<i64>().ok()?;
        return map_minutes_interval(minutes);
    }
    let last = trimmed.chars().last()?;
    let number = &trimmed[..trimmed.len().saturating_sub(1)];
    let multiplier = if number.is_empty() {
        1
    } else {
        number.parse::<i64>().ok()?
    };
    match last {
        'm' => map_minutes_interval(multiplier),
        'h' | 'H' => map_minutes_interval(multiplier * 60),
        'd' | 'D' => match multiplier {
            1 => Some("1d".to_string()),
            3 => Some("3d".to_string()),
            _ => None,
        },
        'w' | 'W' => (multiplier == 1).then_some("1w".to_string()),
        'M' => (multiplier == 1).then_some("1M".to_string()),
        _ => None,
    }
}

fn map_minutes_interval(minutes: i64) -> Option<String> {
    match minutes {
        1 | 3 | 5 | 15 | 30 => Some(format!("{minutes}m")),
        60 => Some("1h".to_string()),
        120 => Some("2h".to_string()),
        240 => Some("4h".to_string()),
        360 => Some("6h".to_string()),
        480 => Some("8h".to_string()),
        720 => Some("12h".to_string()),
        1440 => Some("1d".to_string()),
        4320 => Some("3d".to_string()),
        10080 => Some("1w".to_string()),
        43200 => Some("1M".to_string()),
        _ => None,
    }
}
