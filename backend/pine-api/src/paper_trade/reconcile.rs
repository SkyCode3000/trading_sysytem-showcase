use super::*;

impl PaperTradeService {
    pub async fn restore_snapshot(&self, snapshot: PaperTradeSnapshot) -> PaperTradeSnapshot {
        let mut state = self.inner.write().await;
        state.accounts = snapshot
            .accounts
            .iter()
            .cloned()
            .map(|account| (account.id.clone(), account))
            .collect();
        state.orders = snapshot
            .orders
            .iter()
            .cloned()
            .map(|order| (order.id.clone(), order))
            .collect();
        state.positions = snapshot
            .positions
            .iter()
            .cloned()
            .map(|position| {
                (
                    position_key(&position.account_id, &position.symbol),
                    position,
                )
            })
            .collect();
        state.fills = snapshot.fills.clone();
        state.order_events = snapshot.events.clone();
        state.market_stream = snapshot.market_events.clone();
        state.market_gaps = snapshot.market_gaps.clone();
        state.market_sequence_by_symbol.clear();
        state.market_replay_books.clear();
        state.last_books.clear();
        state.last_prices.clear();
        state.last_market_times.clear();

        for event in state.market_stream.clone() {
            state
                .market_sequence_by_symbol
                .entry(event.symbol.clone())
                .and_modify(|sequence| *sequence = (*sequence).max(event.sequence))
                .or_insert(event.sequence);
            if let Some(price) = event.close.or(event.price) {
                state.last_prices.insert(event.symbol.clone(), price);
            }
            state
                .last_market_times
                .insert(event.symbol.clone(), event.timestamp);
            apply_reconciled_market_event(&mut state.market_replay_books, &event);
        }
        state.last_books = state.market_replay_books.clone();

        state.next_order_id = state
            .orders
            .keys()
            .filter_map(|id| id.strip_prefix("pt-")?.parse::<u64>().ok())
            .max()
            .unwrap_or(0);
        state.next_event_id = state
            .order_events
            .iter()
            .filter_map(|event| event.id.strip_prefix("pte-")?.parse::<u64>().ok())
            .max()
            .unwrap_or(0);

        snapshot
    }
}

fn apply_reconciled_market_event(
    books: &mut HashMap<String, PaperMarketBook>,
    event: &PaperMarketStreamEvent,
) {
    match event.kind {
        PaperMarketStreamKind::Snapshot => {
            if let Some(book) = event.book.as_ref() {
                books.insert(event.symbol.clone(), book.normalized());
            } else {
                books.remove(&event.symbol);
            }
        }
        PaperMarketStreamKind::Delta => {
            if let (Some(current), Some(delta)) =
                (books.get_mut(&event.symbol), event.book.as_ref())
            {
                current.apply_delta(delta);
            } else {
                books.remove(&event.symbol);
            }
        }
        PaperMarketStreamKind::Trade | PaperMarketStreamKind::Bar => {
            if let Some(book) = event.book.as_ref() {
                books.insert(event.symbol.clone(), book.normalized());
            }
        }
    }
}
