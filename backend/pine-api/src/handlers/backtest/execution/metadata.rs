use super::*;
use pine_runtime::Syminfo;

pub(super) async fn load_backtest_syminfo(
    state: &AppState,
    req: &BacktestRequest,
    bars: &[Bar],
) -> Syminfo {
    let metadata = state
        .data_provider()
        .get_symbol_metadata(&req.symbol)
        .await
        .ok();
    let inferred = SymbolMetadata::infer_from_bars(bars);
    let merged_metadata = match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    };
    build_syminfo(&req.symbol, &req.timeframe, merged_metadata.as_ref())
}
