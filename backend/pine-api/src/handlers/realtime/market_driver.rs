use super::*;

pub(super) fn spawn_realtime_market_driver(
    state: AppState,
    session_id: String,
    symbol: String,
    mut tick_rx: broadcast::Receiver<MarketTick>,
) {
    tokio::spawn(async move {
        let mut last_tick_time = state
            .realtime_session_info(&session_id)
            .await
            .and_then(|(_, _, last_bar_time)| last_bar_time);
        let mut last_signature: Option<String> = None;

        if let Some(start_time) = last_tick_time {
            let cached = state
                .cached_market_ticks_since(&symbol, Some(start_time))
                .await;
            if !cached.is_empty() {
                let cached_last = cached.last().map(|tick| tick.time);
                for tick in cached {
                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                    let input = RealtimeTickInput {
                        time: tick.time,
                        price: tick.price,
                        volume: tick.volume,
                        bid: None,
                        ask: None,
                        is_confirmed: false,
                        chart_left_visible_bar_time: None,
                        chart_right_visible_bar_time: None,
                        include_snapshot: false,
                    };
                    if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                        for event in result.events {
                            let _ = result.broadcaster.send(event);
                        }
                    }
                }
                last_tick_time = cached_last;
            } else if let Ok(ticks) = state
                .data_provider()
                .get_market_ticks_live(&symbol, last_tick_time, None, Some(1000))
                .await
            {
                let mut sorted = ticks;
                sorted.sort_by_key(|tick| tick.time);
                for tick in sorted {
                    match last_tick_time {
                        None => {
                            last_signature =
                                Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                        }
                        Some(last_time) if tick.time > last_time => {
                            last_signature =
                                Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                        }
                        Some(last_time) if tick.time < last_time => continue,
                        Some(_) => {
                            let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                            if Some(signature.clone()) == last_signature {
                                continue;
                            }
                            last_signature = Some(signature);
                        }
                    }
                    let input = RealtimeTickInput {
                        time: tick.time,
                        price: tick.price,
                        volume: tick.volume,
                        bid: None,
                        ask: None,
                        is_confirmed: false,
                        chart_left_visible_bar_time: None,
                        chart_right_visible_bar_time: None,
                        include_snapshot: false,
                    };
                    if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                        for event in result.events {
                            let _ = result.broadcaster.send(event);
                        }
                    }
                    last_tick_time = Some(tick.time);
                }
            }
        }

        let mut heartbeat = tokio::time::interval(Duration::from_secs(10));
        heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            tokio::select! {
                _ = heartbeat.tick() => {
                    if !state.has_realtime_session(&session_id).await {
                        break;
                    }
                }
                recv = tick_rx.recv() => {
                    match recv {
                        Ok(tick) => {
                            tracing::debug!(session_id = %session_id, tick_time = tick.time, tick_price = tick.price, "Received tick in realtime driver");
                            match last_tick_time {
                                None => {
                                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                                }
                                Some(last_time) if tick.time > last_time => {
                                    last_signature = Some(format!("{}:{}:{}", tick.time, tick.price, tick.volume));
                                }
                                Some(last_time) if tick.time < last_time => continue,
                                Some(_) => {
                                    let signature = format!("{}:{}:{}", tick.time, tick.price, tick.volume);
                                    if Some(signature.clone()) == last_signature {
                                        continue;
                                    }
                                    last_signature = Some(signature);
                                }
                            }
                            last_tick_time = Some(tick.time);
                            let input = RealtimeTickInput {
                                time: tick.time,
                                price: tick.price,
                                volume: tick.volume,
                                bid: None,
                                ask: None,
                                is_confirmed: false,
                                chart_left_visible_bar_time: None,
                                chart_right_visible_bar_time: None,
                                include_snapshot: false,
                            };
                            if let Ok(result) = apply_tick_update(&state, &session_id, input).await {
                                tracing::debug!(session_id = %session_id, events_count = result.events.len(), "Broadcasting bar events");
                                for event in result.events {
                                    let _ = result.broadcaster.send(event);
                                }
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
            }
        }
    });
}
