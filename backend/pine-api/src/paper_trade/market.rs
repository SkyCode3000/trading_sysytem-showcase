use super::*;

mod process;

impl PaperTradeService {
    pub async fn process_bar(&self, symbol: &str, bar: PaperMarketBar) -> PaperMarketUpdate {
        self.process_market(
            symbol,
            bar.high,
            bar.low,
            bar.close,
            bar.time,
            Some(bar.volume),
        )
        .await
    }

    pub async fn process_tick(&self, symbol: &str, tick: PaperMarketTick) -> PaperMarketUpdate {
        self.process_market(
            symbol,
            tick.price,
            tick.price,
            tick.price,
            tick.time,
            Some(tick.volume),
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
            metrics: None,
        }
    }
}
