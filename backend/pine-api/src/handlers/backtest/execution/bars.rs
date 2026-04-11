use super::*;

pub(super) async fn load_request_bars(
    state: &AppState,
    req: &BacktestRequest,
) -> Result<Vec<Bar>, ApiError> {
    if let Some(custom) = req.bars.as_ref() {
        return Ok(custom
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
            .collect());
    }

    let ohlcv_limit = if req.range.is_some() {
        None
    } else {
        Some(1000)
    };
    state
        .data_provider()
        .get_ohlcv(
            &req.symbol,
            &req.timeframe,
            req.range.as_ref().map(|range| range.from),
            req.range.as_ref().map(|range| range.to),
            ohlcv_limit,
        )
        .await
        .map_err(ApiError::from)
}

pub(super) fn sort_bars_if_needed(bars: &mut [Bar]) {
    if !bars.is_empty() {
        bars.sort_by_key(|bar| bar.time);
    }
}
