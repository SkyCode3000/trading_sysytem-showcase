use super::*;

impl DataProvider {
    pub(super) async fn try_load_cached_bars(
        &self,
        symbol: &str,
        timeframe: &str,
        start_time: Option<i64>,
        end_time: Option<i64>,
        limit: Option<u32>,
    ) -> Option<Vec<Bar>> {
        let cache_root = cache_root()?;
        let path = pick_cached_file(&cache_root, symbol, timeframe)?;
        let raw = tokio::fs::read_to_string(&path).await.ok()?;
        let payload: CachedBarsFile = serde_json::from_str(&raw).ok()?;
        let mut bars: Vec<Bar> = payload
            .bars
            .into_iter()
            .filter_map(|bar| bar.to_bar())
            .collect();
        if bars.is_empty() {
            return None;
        }
        bars.sort_by_key(|bar| bar.time);
        let start = start_time.unwrap_or(0);
        let end = end_time.unwrap_or(0);
        bars.retain(|bar| time_in_range(bar.time, start, end));
        if let Some(limit) = limit {
            let limit = limit as usize;
            if bars.len() > limit {
                if end_time.is_some() || start_time.is_none() {
                    bars = bars[bars.len().saturating_sub(limit)..].to_vec();
                } else {
                    bars.truncate(limit);
                }
            }
        }
        Some(bars)
    }
}
