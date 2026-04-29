use super::*;

pub(super) fn decrement_counter(counter: &AtomicUsize) {
    let mut current = counter.load(Ordering::Relaxed);
    loop {
        if current == 0 {
            break;
        }
        let next = current - 1;
        match counter.compare_exchange(current, next, Ordering::Relaxed, Ordering::Relaxed) {
            Ok(_) => break,
            Err(updated) => current = updated,
        }
    }
}

pub(super) fn start_optimizer_scheduler_loop(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(5));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            process_due_optimizer_schedules(&state).await;
        }
    });
}

pub(super) fn start_autopilot_dry_run_loop(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(
            crate::handlers::autopilot_dry_run_interval_secs(),
        ));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            if !crate::handlers::autopilot_dry_run_enabled() {
                continue;
            }
            if let Err(error) = crate::handlers::process_autopilot_dry_run_once(&state, None).await
            {
                warn!("Autopilot dry-run supervisor failed: {:?}", error);
            }
        }
    });
}

fn next_tick_backoff(current: Duration, err: &DataError) -> Duration {
    let base = match err {
        DataError::ApiError { status, .. } if *status == 429 => Duration::from_secs(2),
        DataError::FetchError(msg) if msg.contains("Circuit breaker") => Duration::from_secs(2),
        _ => Duration::from_millis(500),
    };
    if current.is_zero() {
        base
    } else {
        current.saturating_mul(2).min(Duration::from_secs(10))
    }
}

pub(super) async fn run_market_tick_stream(
    state: AppState,
    symbol: String,
    handle: MarketTickStreamHandle,
    cache_entry: Option<MarketTickCacheEntry>,
) {
    // Get current time and ensure we start from recent time, not old cache
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let max_age_ms = 5 * 60 * 1000; // 5 minutes
    let cached_time = cache_entry.as_ref().and_then(|entry| entry.last_tick_time);
    // If cache is stale or missing, start from 10 seconds ago to get recent ticks
    let mut last_tick_time = cached_time
        .filter(|&t| now_ms - t < max_age_ms)
        .or_else(|| Some(now_ms - 10_000)); // Start from 10 seconds ago if no valid cache
    let mut last_signature = if cached_time.filter(|&t| now_ms - t < max_age_ms).is_some() {
        cache_entry.and_then(|entry| entry.last_signature)
    } else {
        None
    };
    let mut last_cached_ticks: Vec<MarketTick> = Vec::new();
    let mut backoff = Duration::from_millis(0);
    let mut next_fetch_at: Option<Instant> = None;
    let mut interval = tokio::time::interval(Duration::from_millis(500));
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    loop {
        interval.tick().await;
        if handle.subscribers.load(Ordering::Relaxed) == 0 {
            if !last_cached_ticks.is_empty() {
                state
                    .update_market_tick_cache(
                        &symbol,
                        last_tick_time,
                        last_signature,
                        last_cached_ticks,
                    )
                    .await;
            }
            state
                .remove_market_tick_stream_if_idle(&symbol, &handle)
                .await;
            break;
        }

        if let Some(next_fetch) = next_fetch_at {
            if Instant::now() < next_fetch {
                continue;
            }
        }

        let ticks = match state
            .data_provider()
            .get_market_ticks_live(&symbol, last_tick_time, None, Some(1000))
            .await
        {
            Ok(ticks) => {
                backoff = Duration::from_millis(0);
                next_fetch_at = None;
                ticks
            }
            Err(err) => {
                backoff = next_tick_backoff(backoff, &err);
                next_fetch_at = Some(Instant::now() + backoff);
                warn!("Market tick stream error for {}: {}", symbol, err);
                continue;
            }
        };

        if ticks.is_empty() {
            continue;
        }

        let mut sorted = ticks;
        sorted.sort_by_key(|tick| tick.time);

        let mut filtered = Vec::with_capacity(sorted.len());
        for tick in sorted {
            match last_tick_time {
                None => {
                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    filtered.push(tick);
                }
                Some(last_time) if tick.time > last_time => {
                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    filtered.push(tick);
                }
                Some(last_time) if tick.time < last_time => continue,
                Some(_) => {
                    let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                    if Some(signature.clone()) == last_signature {
                        continue;
                    }
                    last_signature = Some(signature);
                    filtered.push(tick);
                }
            }
        }

        if filtered.is_empty() {
            continue;
        }

        last_tick_time = filtered.last().map(|tick| tick.time);

        last_cached_ticks = filtered.clone();
        if !filtered.is_empty() {
            tracing::debug!(symbol = %symbol, ticks_count = filtered.len(), "Sending ticks through broadcast");
        }
        for tick in filtered {
            let _ = handle.sender.send(tick);
        }

        state
            .update_market_tick_cache(
                &symbol,
                last_tick_time,
                last_signature.clone(),
                last_cached_ticks.clone(),
            )
            .await;
    }
}
