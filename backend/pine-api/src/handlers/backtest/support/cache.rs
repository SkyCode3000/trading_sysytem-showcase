use super::*;

pub(in crate::handlers::backtest) fn backtest_cache_key(run_hash: &str) -> String {
    format!("backtest:{}", run_hash)
}

pub(in crate::handlers::backtest) fn elapsed_stage(
    name: &str,
    started_at: Instant,
) -> PerformanceStageResponse {
    PerformanceStageResponse {
        name: name.to_string(),
        duration_ms: started_at.elapsed().as_secs_f64() * 1000.0,
    }
}

pub(in crate::handlers::backtest) fn cache_backtest_response(
    state: AppState,
    run_hash: String,
    response: BacktestResponse,
) {
    tokio::spawn(async move {
        let ttl_secs = state.cache_config().backtest_ttl_secs;
        if ttl_secs == 0 {
            return;
        }
        match serde_json::to_value(&response) {
            Ok(value) => {
                state
                    .cache()
                    .set_json(&backtest_cache_key(&run_hash), &value, ttl_secs)
                    .await;
            }
            Err(err) => debug_log(&format!("Backtest cache serialize skipped: {}", err)),
        }
    });
}
