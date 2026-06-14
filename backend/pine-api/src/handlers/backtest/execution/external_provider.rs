use std::collections::{BTreeSet, HashMap};

use pine_runtime::data_provider::{
    DataProvider, DataProviderError, DataResult, DividendData, EarningsData, FinancialData,
    GapsFillMode, SecurityRequest, SplitData, TimeSeriesData,
};
use pine_runtime::{interpreter::Bar, Syminfo};

use super::super::types::BacktestRequest;

const ECONOMIC_EXTERNAL_SYMBOL_PREFIX: &str = "ECON:";

#[derive(Debug, Clone, Default)]
pub(crate) struct FrozenExternalBarsProvider {
    bars: HashMap<(String, String), Vec<Bar>>,
    economic: HashMap<(String, String), Vec<TimeSeriesData>>,
}

impl FrozenExternalBarsProvider {
    pub(crate) fn from_request(req: &BacktestRequest) -> Option<Self> {
        let external = req.external_bars.as_ref()?;
        let mut bars = HashMap::new();
        let mut economic = HashMap::new();
        for item in external {
            if let Some((country_code, field)) = economic_key_from_external_symbol(&item.symbol) {
                let series = item
                    .bars
                    .iter()
                    .filter_map(|bar| {
                        bar.close.is_finite().then_some(TimeSeriesData {
                            time: bar.time,
                            value: bar.close,
                        })
                    })
                    .collect::<Vec<_>>();
                if !series.is_empty() {
                    economic.insert((country_code, field), series);
                }
                continue;
            }

            let timeframe = normalize_timeframe_key(&item.timeframe);
            let converted = item
                .bars
                .iter()
                .map(|bar| Bar {
                    time: bar.time,
                    open: bar.open,
                    high: bar.high,
                    low: bar.low,
                    close: bar.close,
                    close_time: None,
                    volume: bar.volume,
                })
                .collect::<Vec<_>>();
            if converted.is_empty() || timeframe.is_empty() {
                continue;
            }

            for symbol in symbol_lookup_keys(&item.symbol) {
                bars.insert((symbol, timeframe.clone()), converted.clone());
            }
        }

        (!bars.is_empty() || !economic.is_empty()).then_some(Self { bars, economic })
    }

    fn lookup(&self, symbol: &str, timeframe: &str) -> Option<&Vec<Bar>> {
        let timeframe = normalize_timeframe_key(timeframe);
        for symbol_key in symbol_lookup_keys(symbol) {
            if let Some(bars) = self.bars.get(&(symbol_key, timeframe.clone())) {
                return Some(bars);
            }
        }
        None
    }
}

impl DataProvider for FrozenExternalBarsProvider {
    fn fetch_bars(&self, request: &SecurityRequest) -> DataResult<Vec<Bar>> {
        let Some(bars) = self.lookup(&request.symbol, &request.timeframe) else {
            return Err(DataProviderError::NoDataAvailable);
        };

        let start_time = request.start_time.unwrap_or(i64::MIN);
        let end_time = request.end_time.unwrap_or(i64::MAX);
        let mut filtered = Vec::new();
        let mut previous_before_start = None;
        for bar in bars {
            if bar.time < start_time {
                if matches!(request.gaps, GapsFillMode::Off) && bar.time <= end_time {
                    previous_before_start = Some(bar.clone());
                }
                continue;
            }
            if bar.time > end_time {
                continue;
            }
            if filtered.is_empty() {
                if let Some(previous) = previous_before_start.take() {
                    filtered.push(previous);
                }
            }
            filtered.push(bar.clone());
        }
        if filtered.is_empty() && matches!(request.gaps, GapsFillMode::Off) {
            if let Some(previous) = previous_before_start {
                filtered.push(previous);
            }
        }
        if filtered.is_empty() {
            Err(DataProviderError::NoDataAvailable)
        } else {
            Ok(filtered)
        }
    }

    fn fetch_dividends(
        &self,
        _symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> DataResult<Vec<DividendData>> {
        Err(DataProviderError::NotConfigured)
    }

    fn fetch_earnings(
        &self,
        _symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> DataResult<Vec<EarningsData>> {
        Err(DataProviderError::NotConfigured)
    }

    fn fetch_splits(
        &self,
        _symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> DataResult<Vec<SplitData>> {
        Err(DataProviderError::NotConfigured)
    }

    fn fetch_financial(
        &self,
        _symbol: &str,
        _financial_id: &str,
        _period: &str,
    ) -> DataResult<Vec<FinancialData>> {
        Err(DataProviderError::NotConfigured)
    }

    fn fetch_economic(&self, country_code: &str, field: &str) -> DataResult<Vec<TimeSeriesData>> {
        let key = normalize_economic_key(country_code, field);
        self.economic
            .get(&key)
            .cloned()
            .ok_or(DataProviderError::NoDataAvailable)
    }

    fn fetch_quandl(&self, _ticker: &str, _index: i64) -> DataResult<Vec<TimeSeriesData>> {
        Err(DataProviderError::NotConfigured)
    }

    fn fetch_currency_rate(&self, from: &str, to: &str) -> DataResult<Vec<TimeSeriesData>> {
        if from.eq_ignore_ascii_case(to) {
            return Ok(Vec::new());
        }

        if let Some(series) = self.lookup_currency_pair(from, to, false) {
            return Ok(series);
        }
        if let Some(series) = self.lookup_currency_pair(to, from, true) {
            return Ok(series);
        }

        Err(DataProviderError::NoDataAvailable)
    }

    fn fetch_seed_bars(&self, _source: &str, _symbol: &str) -> DataResult<Vec<Bar>> {
        Err(DataProviderError::NotConfigured)
    }

    fn fetch_syminfo(&self, symbol: &str) -> DataResult<Syminfo> {
        let Some(symbol_key) = symbol_lookup_keys(symbol).into_iter().next() else {
            return Err(DataProviderError::SymbolNotFound(symbol.to_string()));
        };
        let mut info = Syminfo::default();
        if let Some((exchange, ticker)) = symbol_key.split_once(':') {
            info.prefix = Some(exchange.to_string());
            info.ticker = Some(ticker.to_string());
            info.tickerid = Some(symbol_key.clone());
            info.main_tickerid = Some(symbol_key.clone());
        } else {
            info.ticker = Some(symbol_key.clone());
            info.tickerid = Some(symbol_key.clone());
            info.main_tickerid = Some(symbol_key);
        }
        Ok(info)
    }

    fn symbol_exists(&self, symbol: &str) -> bool {
        let keys = symbol_lookup_keys(symbol);
        self.bars
            .keys()
            .any(|(candidate, _)| keys.iter().any(|key| key == candidate))
    }

    fn supported_timeframes(&self, symbol: &str) -> Vec<String> {
        let keys = symbol_lookup_keys(symbol);
        let mut timeframes = BTreeSet::new();
        for (candidate_symbol, timeframe) in self.bars.keys() {
            if keys.iter().any(|key| key == candidate_symbol) {
                timeframes.insert(timeframe.clone());
            }
        }
        timeframes.into_iter().collect()
    }
}

impl FrozenExternalBarsProvider {
    fn lookup_currency_pair(
        &self,
        from: &str,
        to: &str,
        inverse: bool,
    ) -> Option<Vec<TimeSeriesData>> {
        let pair = normalize_symbol_key(&format!("{from}{to}"));
        if pair.is_empty() {
            return None;
        }

        let bars = self
            .lookup(&pair, "D")
            .or_else(|| self.lookup(&pair, "1D"))
            .or_else(|| self.lookup_any_timeframe(&pair))?;

        let series = bars
            .iter()
            .filter_map(|bar| {
                let value = if inverse {
                    (bar.close.is_finite() && bar.close.abs() > f64::EPSILON)
                        .then_some(1.0 / bar.close)?
                } else {
                    bar.close
                };
                value.is_finite().then_some(TimeSeriesData {
                    time: bar.time,
                    value,
                })
            })
            .collect::<Vec<_>>();
        (!series.is_empty()).then_some(series)
    }

    fn lookup_any_timeframe(&self, symbol: &str) -> Option<&Vec<Bar>> {
        for symbol_key in symbol_lookup_keys(symbol) {
            if let Some((_, bars)) = self
                .bars
                .iter()
                .find(|((candidate, _), _)| candidate == &symbol_key)
            {
                return Some(bars);
            }
        }
        None
    }
}

pub(crate) fn economic_external_series_symbol(country_code: &str, field: &str) -> String {
    let (country_code, field) = normalize_economic_key(country_code, field);
    format!("{ECONOMIC_EXTERNAL_SYMBOL_PREFIX}{country_code}:{field}")
}

fn economic_key_from_external_symbol(symbol: &str) -> Option<(String, String)> {
    let value = symbol.trim();
    let (prefix, rest) = value.split_once(':')?;
    if !prefix.eq_ignore_ascii_case("ECON") {
        return None;
    }
    let (country_code, field) = rest.split_once(':')?;
    let key = normalize_economic_key(country_code, field);
    (!key.0.is_empty() && !key.1.is_empty()).then_some(key)
}

fn normalize_economic_key(country_code: &str, field: &str) -> (String, String) {
    (
        country_code.trim().to_ascii_uppercase(),
        field.trim().to_ascii_uppercase(),
    )
}

fn symbol_lookup_keys(symbol: &str) -> Vec<String> {
    let normalized = normalize_symbol_key(symbol);
    if normalized.is_empty() {
        return Vec::new();
    }
    let mut keys = vec![normalized.clone()];
    if let Some((_, ticker)) = normalized.split_once(':') {
        if !ticker.is_empty() {
            keys.push(ticker.to_string());
        }
    }
    keys
}

fn normalize_symbol_key(symbol: &str) -> String {
    let mut value = symbol.trim();
    for marker in ['#', '$', '^', '~', '@'] {
        if let Some(index) = value.find(marker) {
            value = &value[..index];
            break;
        }
    }
    value
        .chars()
        .filter(|ch| !ch.is_whitespace())
        .collect::<String>()
        .to_ascii_uppercase()
}

fn normalize_timeframe_key(timeframe: &str) -> String {
    let trimmed = timeframe.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if matches!(trimmed, "M" | "1M") {
        return "M".to_string();
    }
    if trimmed.ends_with('M')
        && trimmed[..trimmed.len() - 1]
            .chars()
            .all(|ch| ch.is_ascii_digit())
    {
        return trimmed.to_ascii_uppercase();
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(minutes) = lower.strip_suffix('m') {
        if !minutes.is_empty() && minutes.chars().all(|ch| ch.is_ascii_digit()) {
            return minutes.to_string();
        }
    }
    if let Some(hours) = lower.strip_suffix('h') {
        if let Ok(value) = hours.parse::<u32>() {
            return (value * 60).to_string();
        }
    }
    match lower.as_str() {
        "1d" | "d" => "D".to_string(),
        "1w" | "w" => "W".to_string(),
        "1mo" | "1month" | "month" => "M".to_string(),
        _ => trimmed.to_ascii_uppercase(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::BarData;
    use crate::handlers::backtest::types::BacktestExternalBars;

    #[test]
    fn frozen_provider_matches_exchange_and_ticker_aliases() {
        let request = BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "BINANCE:SOLUSDT".to_string(),
            timeframe: "1w".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: Some(false),
            external_bars: Some(vec![BacktestExternalBars {
                symbol: "BINANCE:SOLUSDT".to_string(),
                timeframe: "1m".to_string(),
                bars: vec![BarData {
                    time: 1000,
                    open: 1.0,
                    high: 2.0,
                    low: 0.5,
                    close: 1.5,
                    volume: 10.0,
                }],
            }]),
            output: None,
        };
        let provider = FrozenExternalBarsProvider::from_request(&request).unwrap();
        let bars = provider
            .fetch_bars(&SecurityRequest {
                symbol: "SOLUSDT".to_string(),
                timeframe: "1".to_string(),
                start_time: Some(0),
                end_time: Some(2000),
                ..SecurityRequest::default()
            })
            .unwrap();

        assert_eq!(bars.len(), 1);
        assert_eq!(bars[0].close, 1.5);
        assert!(provider.symbol_exists("BINANCE:SOLUSDT"));
        assert_eq!(provider.supported_timeframes("SOLUSDT"), vec!["1"]);
    }

    #[test]
    fn frozen_provider_includes_previous_bar_for_gaps_off_carry_forward() {
        let request = BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "AMEX:SPY".to_string(),
            timeframe: "D".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: Some(false),
            external_bars: Some(vec![BacktestExternalBars {
                symbol: "PCTABOVEVWAP.US".to_string(),
                timeframe: "D".to_string(),
                bars: vec![
                    BarData {
                        time: 39_450_600_000,
                        open: 0.0,
                        high: 0.0,
                        low: 0.0,
                        close: 0.0,
                        volume: 1.0,
                    },
                    BarData {
                        time: 1_285_681_800_000,
                        open: 93.35,
                        high: 93.35,
                        low: 93.35,
                        close: 93.35,
                        volume: 1.0,
                    },
                ],
            }]),
            output: None,
        };
        let provider = FrozenExternalBarsProvider::from_request(&request).unwrap();

        let bars = provider
            .fetch_bars(&SecurityRequest {
                symbol: "PCTABOVEVWAP.US".to_string(),
                timeframe: "D".to_string(),
                gaps: GapsFillMode::Off,
                start_time: Some(765_639_000_000),
                end_time: Some(1_785_000_000_000),
                ..SecurityRequest::default()
            })
            .unwrap();

        assert_eq!(bars.len(), 2);
        assert_eq!(bars[0].time, 39_450_600_000);
        assert_eq!(bars[0].close, 0.0);
        assert_eq!(bars[1].time, 1_285_681_800_000);
    }

    #[test]
    fn frozen_provider_replays_currency_rates_from_captured_bars() {
        let request = BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "BINANCE:SOLUSDT".to_string(),
            timeframe: "1w".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: Some(false),
            external_bars: Some(vec![BacktestExternalBars {
                symbol: "FX_IDC:GBPUSD".to_string(),
                timeframe: "D".to_string(),
                bars: vec![BarData {
                    time: 1000,
                    open: 1.20,
                    high: 1.30,
                    low: 1.10,
                    close: 1.25,
                    volume: 0.0,
                }],
            }]),
            output: None,
        };
        let provider = FrozenExternalBarsProvider::from_request(&request).unwrap();

        let direct = provider.fetch_currency_rate("GBP", "USD").unwrap();
        assert_eq!(direct.len(), 1);
        assert_eq!(direct[0].value, 1.25);

        let inverse = provider.fetch_currency_rate("USD", "GBP").unwrap();
        assert_eq!(inverse.len(), 1);
        assert!((inverse[0].value - 0.8).abs() < 1e-12);
    }

    #[test]
    fn frozen_provider_replays_economic_series_from_external_marker() {
        let request = BacktestRequest {
            client_run_id: None,
            ir_id: "ir".to_string(),
            symbol: "BINANCE:SOLUSDT".to_string(),
            timeframe: "1w".to_string(),
            range: None,
            bars: None,
            bar_index_offset: None,
            engine: None,
            inputs: None,
            strategy_settings: None,
            execution_model: None,
            realtime: false,
            external_data: Some(false),
            external_bars: Some(vec![BacktestExternalBars {
                symbol: economic_external_series_symbol("US", "GDP"),
                timeframe: "E".to_string(),
                bars: vec![
                    BarData {
                        time: 1000,
                        open: 21_000.0,
                        high: 21_000.0,
                        low: 21_000.0,
                        close: 21_000.0,
                        volume: 0.0,
                    },
                    BarData {
                        time: 2000,
                        open: 22_000.0,
                        high: 22_000.0,
                        low: 22_000.0,
                        close: 22_000.0,
                        volume: 0.0,
                    },
                ],
            }]),
            output: None,
        };
        let provider = FrozenExternalBarsProvider::from_request(&request).unwrap();

        let series = provider.fetch_economic("us", "gdp").unwrap();

        assert_eq!(series.len(), 2);
        assert_eq!(series[0].time, 1000);
        assert_eq!(series[0].value, 21_000.0);
        assert_eq!(series[1].value, 22_000.0);
        assert!(!provider.symbol_exists("ECON:US:GDP"));
    }
}
