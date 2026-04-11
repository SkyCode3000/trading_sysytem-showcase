use super::*;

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
        self.block_on(self.api.get_dividends(&normalized, _start_time, _end_time))
    }

    fn fetch_earnings(
        &self,
        symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> Result<Vec<EarningsData>, DataProviderError> {
        let normalized = self.normalize_symbol(symbol);
        self.block_on(self.api.get_earnings(&normalized, _start_time, _end_time))
    }

    fn fetch_splits(
        &self,
        symbol: &str,
        _start_time: i64,
        _end_time: i64,
    ) -> Result<Vec<SplitData>, DataProviderError> {
        let normalized = self.normalize_symbol(symbol);
        self.block_on(self.api.get_splits(&normalized, _start_time, _end_time))
    }

    fn fetch_financial(
        &self,
        _symbol: &str,
        _financial_id: &str,
        _period: &str,
    ) -> Result<Vec<FinancialData>, DataProviderError> {
        let normalized = self.normalize_symbol(_symbol);
        self.block_on(self.api.get_financial(&normalized, _financial_id, _period))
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
        self.block_on(self.api.get_symbol_metadata(&normalized))
            .is_ok()
    }

    fn supported_timeframes(&self, _symbol: &str) -> Vec<String> {
        supported_timeframes_list()
    }
}
