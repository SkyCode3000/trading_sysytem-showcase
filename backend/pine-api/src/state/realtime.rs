use super::*;

impl AppState {
    /// Insert realtime session
    pub async fn insert_realtime_session(&self, id: String, session: RealtimeSession) {
        let mut sessions = self.inner.realtime_sessions.write().await;
        sessions.insert(id, session);
    }

    /// Remove realtime session
    pub async fn remove_realtime_session(&self, id: &str) -> Option<RealtimeSession> {
        let mut sessions = self.inner.realtime_sessions.write().await;
        let session = sessions.remove(id);
        let symbol = session.as_ref().map(|session| session.symbol.clone());
        drop(sessions);
        if let Some(symbol) = symbol {
            self.unsubscribe_market_ticks(&symbol).await;
        }
        session
    }

    /// Access realtime sessions map for mutation
    pub async fn realtime_sessions_mut(
        &self,
    ) -> tokio::sync::RwLockWriteGuard<'_, HashMap<String, RealtimeSession>> {
        self.inner.realtime_sessions.write().await
    }

    /// Get a realtime session broadcast sender
    pub async fn realtime_session_sender(
        &self,
        id: &str,
    ) -> Option<broadcast::Sender<serde_json::Value>> {
        let sessions = self.inner.realtime_sessions.read().await;
        if let Some(sender) = sessions.get(id).map(|s| s.broadcaster.clone()) {
            return Some(sender);
        }
        drop(sessions);
        self.realtime_workers().sender(id).await
    }

    /// Get a snapshot of the last known realtime state
    pub async fn realtime_session_snapshot(&self, id: &str) -> Option<serde_json::Value> {
        let sessions = self.inner.realtime_sessions.read().await;
        if let Some(snapshot) = sessions
            .get(id)
            .and_then(|s| s.last_snapshot.clone())
            .and_then(|snapshot| serde_json::to_value(snapshot).ok())
        {
            return Some(snapshot);
        }
        drop(sessions);
        self.realtime_workers().snapshot(id).await
    }

    /// Get realtime session metadata (symbol, timeframe, last bar time)
    pub async fn realtime_session_info(&self, id: &str) -> Option<(String, String, Option<i64>)> {
        let sessions = self.inner.realtime_sessions.read().await;
        sessions.get(id).map(|session| {
            (
                session.symbol.clone(),
                session.timeframe.clone(),
                session.history_bars.last().map(|bar| bar.time),
            )
        })
    }

    pub async fn has_realtime_session(&self, id: &str) -> bool {
        let sessions = self.inner.realtime_sessions.read().await;
        if sessions.contains_key(id) {
            return true;
        }
        drop(sessions);
        self.realtime_workers().has_session(id).await
    }

    pub async fn subscribe_market_ticks(&self, symbol: &str) -> broadcast::Receiver<MarketTick> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            let (_tx, rx) = broadcast::channel(1);
            return rx;
        }

        let mut streams = self.inner.market_tick_streams.write().await;
        if let Some(handle) = streams.get(&symbol) {
            handle.subscribers.fetch_add(1, Ordering::Relaxed);
            return handle.sender.subscribe();
        }

        let (sender, _) = broadcast::channel(2048);
        let subscribers = Arc::new(AtomicUsize::new(1));
        let handle = MarketTickStreamHandle {
            sender: sender.clone(),
            subscribers: subscribers.clone(),
        };
        streams.insert(symbol.clone(), handle.clone());
        drop(streams);

        let cache_entry = self.market_tick_cache_entry(&symbol).await;
        let state = self.clone();
        tokio::spawn(async move {
            run_market_tick_stream(state, symbol, handle, cache_entry).await;
        });

        sender.subscribe()
    }

    pub async fn unsubscribe_market_ticks(&self, symbol: &str) {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return;
        }
        let streams = self.inner.market_tick_streams.read().await;
        if let Some(handle) = streams.get(&symbol) {
            decrement_counter(&handle.subscribers);
        }
    }

    pub async fn cached_market_ticks_since(
        &self,
        symbol: &str,
        since_time: Option<i64>,
    ) -> Vec<MarketTick> {
        let symbol = normalize_binance_symbol(symbol);
        if symbol.is_empty() {
            return Vec::new();
        }
        let entry = self.market_tick_cache_entry(&symbol).await;
        let Some(entry) = entry else {
            return Vec::new();
        };
        let mut ticks = entry.ticks;
        if let Some(since_time) = since_time {
            ticks.retain(|tick| tick.time > since_time);
        }
        ticks
    }

    pub(super) async fn market_tick_cache_entry(
        &self,
        symbol: &str,
    ) -> Option<MarketTickCacheEntry> {
        let ttl_secs = self.data_provider().ticks_cache_ttl_secs();
        if ttl_secs == 0 {
            return None;
        }
        let ttl = Duration::from_secs(ttl_secs);
        let mut cache = self.inner.market_tick_cache.write().await;
        match cache.get(symbol) {
            Some(entry) if entry.cached_at.elapsed() <= ttl => Some(entry.clone()),
            Some(_) => {
                cache.remove(symbol);
                None
            }
            None => None,
        }
    }

    pub(super) async fn update_market_tick_cache(
        &self,
        symbol: &str,
        last_tick_time: Option<i64>,
        last_signature: Option<String>,
        ticks: Vec<MarketTick>,
    ) {
        let ttl_secs = self.data_provider().ticks_cache_ttl_secs();
        if ttl_secs == 0 {
            return;
        }
        let mut cache = self.inner.market_tick_cache.write().await;
        cache.insert(
            symbol.to_string(),
            MarketTickCacheEntry {
                last_tick_time,
                last_signature,
                cached_at: Instant::now(),
                ticks,
            },
        );
    }

    pub(super) async fn remove_market_tick_stream_if_idle(
        &self,
        symbol: &str,
        handle: &MarketTickStreamHandle,
    ) {
        if handle.subscribers.load(Ordering::Relaxed) != 0 {
            return;
        }
        let mut streams = self.inner.market_tick_streams.write().await;
        let Some(current) = streams.get(symbol) else {
            return;
        };
        if Arc::ptr_eq(&current.subscribers, &handle.subscribers)
            && current.subscribers.load(Ordering::Relaxed) == 0
        {
            streams.remove(symbol);
        }
    }
}
