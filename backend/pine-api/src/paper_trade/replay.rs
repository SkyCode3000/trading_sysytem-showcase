use super::*;

struct PreparedMarketEvent {
    symbol: String,
    high: f64,
    low: f64,
    last_price: f64,
    timestamp: i64,
    volume: Option<f64>,
    book: Option<PaperMarketBook>,
    gaps: Vec<PaperMarketReplayGap>,
}

impl PaperTradeService {
    pub async fn apply_market_stream_event(
        &self,
        event: PaperMarketStreamEvent,
    ) -> PaperMarketUpdate {
        self.apply_market_stream_event_inner(None, event).await
    }

    pub async fn apply_market_stream_event_for_account(
        &self,
        account_id: &str,
        event: PaperMarketStreamEvent,
    ) -> PaperMarketUpdate {
        self.apply_market_stream_event_inner(Some(account_id), event)
            .await
    }

    pub async fn replay_market_stream<I>(&self, events: I) -> PaperMarketReplayReport
    where
        I: IntoIterator<Item = PaperMarketStreamEvent>,
    {
        self.replay_market_stream_inner(None, events).await
    }

    pub async fn replay_market_stream_for_account<I>(
        &self,
        account_id: &str,
        events: I,
    ) -> PaperMarketReplayReport
    where
        I: IntoIterator<Item = PaperMarketStreamEvent>,
    {
        self.replay_market_stream_inner(Some(account_id), events)
            .await
    }

    pub async fn list_market_stream_events(
        &self,
        symbol: Option<&str>,
    ) -> Vec<PaperMarketStreamEvent> {
        let state = self.inner.read().await;
        state
            .market_stream
            .iter()
            .filter(|event| symbol.map_or(true, |value| event.symbol == value))
            .cloned()
            .collect()
    }

    pub async fn list_market_replay_gaps(&self, symbol: Option<&str>) -> Vec<PaperMarketReplayGap> {
        let state = self.inner.read().await;
        state
            .market_gaps
            .iter()
            .filter(|gap| symbol.map_or(true, |value| gap.symbol == value))
            .cloned()
            .collect()
    }

    async fn apply_market_stream_event_inner(
        &self,
        account_id_filter: Option<&str>,
        event: PaperMarketStreamEvent,
    ) -> PaperMarketUpdate {
        let prepared = self.prepare_market_stream_event(event).await;
        let mut update = self
            .process_market(
                account_id_filter,
                &prepared.symbol,
                prepared.high,
                prepared.low,
                prepared.last_price,
                prepared.timestamp,
                prepared.volume,
                prepared.book,
            )
            .await;
        update.market_gaps = prepared.gaps;
        update
    }

    async fn replay_market_stream_inner<I>(
        &self,
        account_id_filter: Option<&str>,
        events: I,
    ) -> PaperMarketReplayReport
    where
        I: IntoIterator<Item = PaperMarketStreamEvent>,
    {
        let mut updates = Vec::new();
        let mut gaps = Vec::new();
        let mut last_sequence = None;
        for event in events {
            last_sequence = Some(event.sequence);
            let update = self
                .apply_market_stream_event_inner(account_id_filter, event)
                .await;
            gaps.extend(update.market_gaps.iter().cloned());
            updates.push(update);
        }
        PaperMarketReplayReport {
            updates,
            gaps,
            last_sequence,
        }
    }

    async fn prepare_market_stream_event(
        &self,
        event: PaperMarketStreamEvent,
    ) -> PreparedMarketEvent {
        let mut state = self.inner.write().await;
        let symbol = event.symbol.clone();
        let previous_replay_book = state.market_replay_books.get(&symbol).cloned();
        let mut gaps = detect_market_gaps(&state, &event);
        if event.kind == PaperMarketStreamKind::Delta && previous_replay_book.is_none() {
            gaps.push(PaperMarketReplayGap {
                symbol: symbol.clone(),
                expected_sequence: event
                    .previous_sequence
                    .map(|sequence| sequence.saturating_add(1))
                    .unwrap_or(event.sequence),
                actual_sequence: event.sequence,
                previous_sequence: event.previous_sequence,
                timestamp: event.timestamp,
                reason: "delta_without_snapshot".to_string(),
            });
        }
        if event.kind == PaperMarketStreamKind::Delta && event.book.is_none() {
            gaps.push(PaperMarketReplayGap {
                symbol: symbol.clone(),
                expected_sequence: event.sequence,
                actual_sequence: event.sequence,
                previous_sequence: event.previous_sequence,
                timestamp: event.timestamp,
                reason: "delta_without_book".to_string(),
            });
        }

        let has_gap = !gaps.is_empty();
        let book = prepare_replay_book(&event, previous_replay_book, has_gap);
        if let Some(book) = book.as_ref() {
            state
                .market_replay_books
                .insert(symbol.clone(), book.clone());
        } else if has_gap || matches!(event.kind, PaperMarketStreamKind::Snapshot) {
            state.market_replay_books.remove(&symbol);
        }

        state
            .market_sequence_by_symbol
            .insert(symbol.clone(), event.sequence);
        state.market_stream.push(event.clone());
        state.market_gaps.extend(gaps.iter().cloned());

        let fallback_price = state.last_prices.get(&symbol).copied();
        let last_price = market_event_price(&event, book.as_ref(), fallback_price);
        let (high, low) = market_event_range(&event, last_price);

        PreparedMarketEvent {
            symbol,
            high,
            low,
            last_price,
            timestamp: event.timestamp,
            volume: event.volume,
            book,
            gaps,
        }
    }
}

fn detect_market_gaps(
    state: &PaperTradeState,
    event: &PaperMarketStreamEvent,
) -> Vec<PaperMarketReplayGap> {
    let last_sequence = state.market_sequence_by_symbol.get(&event.symbol).copied();
    let mut gaps = Vec::new();

    if let Some(last_sequence) = last_sequence {
        let expected_sequence = last_sequence.saturating_add(1);
        if event.sequence != expected_sequence {
            gaps.push(PaperMarketReplayGap {
                symbol: event.symbol.clone(),
                expected_sequence,
                actual_sequence: event.sequence,
                previous_sequence: event.previous_sequence,
                timestamp: event.timestamp,
                reason: "sequence_gap".to_string(),
            });
        }
        if event.previous_sequence.map_or(false, |previous_sequence| {
            previous_sequence != last_sequence
        }) {
            gaps.push(PaperMarketReplayGap {
                symbol: event.symbol.clone(),
                expected_sequence,
                actual_sequence: event.sequence,
                previous_sequence: event.previous_sequence,
                timestamp: event.timestamp,
                reason: "previous_sequence_mismatch".to_string(),
            });
        }
    } else if let Some(previous_sequence) = event.previous_sequence {
        let expected_sequence = previous_sequence.saturating_add(1);
        if event.sequence != expected_sequence {
            gaps.push(PaperMarketReplayGap {
                symbol: event.symbol.clone(),
                expected_sequence,
                actual_sequence: event.sequence,
                previous_sequence: event.previous_sequence,
                timestamp: event.timestamp,
                reason: "first_event_sequence_gap".to_string(),
            });
        }
    }

    gaps
}

fn prepare_replay_book(
    event: &PaperMarketStreamEvent,
    previous_book: Option<PaperMarketBook>,
    has_gap: bool,
) -> Option<PaperMarketBook> {
    match event.kind {
        PaperMarketStreamKind::Snapshot => event.book.as_ref().map(PaperMarketBook::normalized),
        PaperMarketStreamKind::Delta => {
            if has_gap {
                return None;
            }
            let mut book = previous_book?;
            book.apply_delta(event.book.as_ref()?);
            Some(book)
        }
        PaperMarketStreamKind::Trade | PaperMarketStreamKind::Bar => event
            .book
            .as_ref()
            .map(PaperMarketBook::normalized)
            .or_else(|| (!has_gap).then_some(previous_book).flatten()),
    }
}

fn market_event_price(
    event: &PaperMarketStreamEvent,
    book: Option<&PaperMarketBook>,
    fallback_price: Option<f64>,
) -> f64 {
    event
        .close
        .or(event.price)
        .or_else(|| book.and_then(book_mid_price))
        .or(fallback_price)
        .unwrap_or(0.0)
}

fn market_event_range(event: &PaperMarketStreamEvent, last_price: f64) -> (f64, f64) {
    if event.kind == PaperMarketStreamKind::Bar {
        (
            event.high.unwrap_or(last_price),
            event.low.unwrap_or(last_price),
        )
    } else {
        (last_price, last_price)
    }
}

fn book_mid_price(book: &PaperMarketBook) -> Option<f64> {
    match (book.best_bid_price(), book.best_ask_price()) {
        (Some(bid), Some(ask)) => Some((bid + ask) * 0.5),
        (Some(bid), None) => Some(bid),
        (None, Some(ask)) => Some(ask),
        (None, None) => None,
    }
}
