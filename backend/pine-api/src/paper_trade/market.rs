use super::*;

mod process;

impl PaperTradeService {
    pub async fn process_bar(&self, symbol: &str, bar: PaperMarketBar) -> PaperMarketUpdate {
        self.process_market(
            None,
            symbol,
            bar.high,
            bar.low,
            bar.close,
            bar.time,
            Some(bar.volume),
            None,
        )
        .await
    }

    pub async fn process_bar_with_book(
        &self,
        symbol: &str,
        bar: PaperMarketBar,
        book: Option<PaperMarketBook>,
    ) -> PaperMarketUpdate {
        self.process_market(
            None,
            symbol,
            bar.high,
            bar.low,
            bar.close,
            bar.time,
            Some(bar.volume),
            book,
        )
        .await
    }

    pub async fn process_bar_for_account(
        &self,
        account_id: &str,
        symbol: &str,
        bar: PaperMarketBar,
    ) -> PaperMarketUpdate {
        self.process_market(
            Some(account_id),
            symbol,
            bar.high,
            bar.low,
            bar.close,
            bar.time,
            Some(bar.volume),
            None,
        )
        .await
    }

    pub async fn process_bar_for_account_with_book(
        &self,
        account_id: &str,
        symbol: &str,
        bar: PaperMarketBar,
        book: Option<PaperMarketBook>,
    ) -> PaperMarketUpdate {
        self.process_market(
            Some(account_id),
            symbol,
            bar.high,
            bar.low,
            bar.close,
            bar.time,
            Some(bar.volume),
            book,
        )
        .await
    }

    pub async fn process_tick(&self, symbol: &str, tick: PaperMarketTick) -> PaperMarketUpdate {
        self.process_market(
            None,
            symbol,
            tick.price,
            tick.price,
            tick.price,
            tick.time,
            Some(tick.volume),
            None,
        )
        .await
    }

    pub async fn process_tick_with_book(
        &self,
        symbol: &str,
        tick: PaperMarketTick,
        book: Option<PaperMarketBook>,
    ) -> PaperMarketUpdate {
        self.process_market(
            None,
            symbol,
            tick.price,
            tick.price,
            tick.price,
            tick.time,
            Some(tick.volume),
            book,
        )
        .await
    }

    pub async fn process_tick_for_account(
        &self,
        account_id: &str,
        symbol: &str,
        tick: PaperMarketTick,
    ) -> PaperMarketUpdate {
        self.process_market(
            Some(account_id),
            symbol,
            tick.price,
            tick.price,
            tick.price,
            tick.time,
            Some(tick.volume),
            None,
        )
        .await
    }

    pub async fn process_tick_for_account_with_book(
        &self,
        account_id: &str,
        symbol: &str,
        tick: PaperMarketTick,
        book: Option<PaperMarketBook>,
    ) -> PaperMarketUpdate {
        self.process_market(
            Some(account_id),
            symbol,
            tick.price,
            tick.price,
            tick.price,
            tick.time,
            Some(tick.volume),
            book,
        )
        .await
    }

    pub async fn snapshot(&self) -> PaperTradeSnapshot {
        let state = self.inner.read().await;
        PaperTradeSnapshot {
            accounts: state.accounts.values().cloned().collect(),
            orders: state.orders.values().cloned().collect(),
            positions: state.positions.values().cloned().collect(),
            fills: state.fills.clone(),
            events: state.order_events.clone(),
            market_events: state.market_stream.clone(),
            market_gaps: state.market_gaps.clone(),
            metrics: None,
        }
    }
}
