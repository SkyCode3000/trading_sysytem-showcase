use std::collections::HashMap;

use once_cell::sync::Lazy;
use tokio::sync::{oneshot, Mutex};

use crate::data::{BarData, OhlcvResponse, SymbolMetadata};
use crate::error::ApiError;
use crate::services::syminfo::build_syminfo;
use crate::state::AppState;

use super::request::{OhlcvDataRequest, OhlcvRequestKey};

type OhlcvResult = Result<OhlcvResponse, ApiError>;

static OHLVC_INFLIGHT: Lazy<Mutex<HashMap<OhlcvRequestKey, Vec<oneshot::Sender<OhlcvResult>>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

pub(super) async fn coalesce_ohlcv(state: AppState, request: OhlcvDataRequest) -> OhlcvResult {
    let key = request.key();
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
            let result = fetch_ohlcv_response(&state, &request).await;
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

async fn fetch_ohlcv_response(state: &AppState, request: &OhlcvDataRequest) -> OhlcvResult {
    let bars = state
        .data_provider()
        .get_ohlcv(
            &request.symbol,
            &request.timeframe,
            request.start_time,
            request.end_time,
            request.limit,
        )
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

    let metadata = state
        .data_provider()
        .get_symbol_metadata(&request.symbol)
        .await
        .ok();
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
        .map(|meta| build_syminfo(&request.symbol, &request.timeframe, Some(meta)));

    Ok(OhlcvResponse {
        symbol: request.symbol.clone(),
        timeframe: request.timeframe.clone(),
        bars: bar_data,
        syminfo,
    })
}
