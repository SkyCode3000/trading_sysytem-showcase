pub(super) const EXCHANGE_SYMBOLS_CACHE_KEY: &str = "binance:exchange_symbols_spot_v1";
pub(super) const SYMBOL_MARKET_STATS_CACHE_KEY: &str = "binance:symbol_market_stats_spot_v1";
pub(super) const SYMBOL_MARKET_STATS_TTL_SECS: u64 = 15;

pub(super) fn ohlcv_cache_key(
    symbol: &str,
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> String {
    format!(
        "binance:ohlcv:{}:{}:{:?}:{:?}:{:?}",
        symbol, timeframe, start_time, end_time, limit
    )
}

pub(super) fn ticks_cache_key(
    symbol: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> String {
    format!(
        "binance:ticks:{}:{:?}:{:?}:{:?}",
        symbol, start_time, end_time, limit
    )
}
