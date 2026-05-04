use std::collections::HashMap;

use once_cell::sync::Lazy;
use tokio::sync::{oneshot, Mutex};

use crate::data::{BarData, OhlcvResponse, SymbolMetadata};
use crate::error::ApiError;
use crate::services::syminfo::build_syminfo;
use crate::state::AppState;

type OhlcvResult = Result<OhlcvResponse, ApiError>;

#[derive(Debug, Clone, Hash, PartialEq, Eq)]
pub(super) struct OhlcvRequestKey {
    pub(super) symbol: String,
    pub(super) timeframe: String,
    pub(super) start_time: Option<i64>,
    pub(super) end_time: Option<i64>,
    pub(super) limit: Option<u32>,
}

static OHLVC_INFLIGHT: Lazy<Mutex<HashMap<OhlcvRequestKey, Vec<oneshot::Sender<OhlcvResult>>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

pub(super) async fn coalesce_ohlcv(
    state: AppState,
    key: OhlcvRequestKey,
    symbol: String,
    timeframe: String,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> OhlcvResult {
    let (tx, rx) = oneshot::channel();
    let should_spawn = {
        let mut inflight = OHLVC_INFLIGHT.lock().await;
        if let Some(waiters) = inflight.get_mut(&key) {
            waiters.push(tx);
            false
        } else {
            inflight.insert(key.clone(), vec![tx]);
            true
        }
    };

    if should_spawn {
        let state = state.clone();
        tokio::spawn(async move {
            let result =
                fetch_ohlcv_response(&state, &symbol, &timeframe, start_time, end_time, limit)
                    .await;
            let waiters = {
                let mut inflight = OHLVC_INFLIGHT.lock().await;
                inflight.remove(&key).unwrap_or_default()
            };
            for waiter in waiters {
                let _ = waiter.send(result.clone());
            }
        });
    }

    rx.await
        .unwrap_or_else(|_| Err(ApiError::internal("Request coalescing failed")))
}

async fn fetch_ohlcv_response(
    state: &AppState,
    symbol: &str,
    timeframe: &str,
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> OhlcvResult {
    let bars = state
        .data_provider()
        .get_ohlcv(symbol, timeframe, start_time, end_time, limit)
        .await
        .map_err(ApiError::from)?;

    let bar_data: Vec<BarData> = bars
        .iter()
        .map(|b| BarData {
            time: b.time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
        })
        .collect();

    let metadata = state.data_provider().get_symbol_metadata(symbol).await.ok();
    let inferred = SymbolMetadata::infer_from_bar_data(&bar_data);
    let metadata = match (metadata, inferred) {
        (Some(mut meta), Some(inferred)) => {
            meta.merge_missing(inferred);
            Some(meta)
        }
        (Some(meta), None) => Some(meta),
        (None, Some(inferred)) => Some(inferred),
        (None, None) => None,
    };
    let syminfo = metadata
        .as_ref()
        .map(|meta| build_syminfo(symbol, timeframe, Some(meta)));

    Ok(OhlcvResponse {
        symbol: symbol.to_string(),
        timeframe: timeframe.to_string(),
        bars: bar_data,
        syminfo,
    })
}
