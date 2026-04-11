//! Symbol list, market stats, and syminfo lookup for the real data provider.

use super::*;

impl DataProvider {
    /// Get symbol mintick (tick size) if available
    pub async fn get_symbol_mintick(&self, symbol: &str) -> Result<Option<f64>, DataError> {
        Ok(self.get_symbol_metadata(symbol).await?.mintick)
    }

    /// Get symbol metadata if available
    #[tracing::instrument(skip(self), fields(symbol = %symbol))]
    pub async fn get_symbol_metadata(&self, symbol: &str) -> Result<SymbolMetadata, DataError> {
        let key = normalize_binance_symbol(symbol);
        if key.is_empty() {
            return Err(DataError::InvalidRequest("Symbol is empty".to_string()));
        }
        let cache_key = format!("binance:symbol_meta:{}", key);
        let cache_ttl = self.inner.cache_config.symbol_meta_ttl_secs;
        if cache_ttl > 0 {
            if let Some(value) = self.inner.cache_store.get_json(&cache_key, cache_ttl).await {
                record_cache_result("symbol_meta", "cache_store", true);
                return Ok(value);
            }
            record_cache_result("symbol_meta", "cache_store", false);
        }

        let (info, timezone) = self.fetch_binance_symbol_info(&key).await?;
        let meta = info.metadata(timezone.as_deref());

        if cache_ttl > 0 {
            self.inner
                .cache_store
                .set_json(&cache_key, &meta, cache_ttl)
                .await;
        }

        Ok(meta)
    }
}
