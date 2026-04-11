use std::time::{Duration as StdDuration, Instant};

use metrics::{counter, histogram};
use pine_runtime::interpreter::Bar;
use rand::Rng;
use serde::{Deserialize, Serialize};
use tokio::time::sleep;

use super::REALTIME_CACHE_LIMIT;

pub(super) fn record_cache_result(dataset: &'static str, layer: &'static str, hit: bool) {
    let result = if hit { "hit" } else { "miss" };
    let labels = [("dataset", dataset), ("layer", layer), ("result", result)];
    counter!("cache_requests_total", &labels).increment(1);
}

pub(super) fn record_cache_error(dataset: &'static str, layer: &'static str) {
    let labels = [("dataset", dataset), ("layer", layer)];
    counter!("cache_errors_total", &labels).increment(1);
}

pub(super) fn record_external_latency(
    provider: &'static str,
    endpoint: &'static str,
    outcome: &'static str,
    elapsed_secs: f64,
) {
    let labels = [
        ("provider", provider),
        ("endpoint", endpoint),
        ("outcome", outcome),
    ];
    counter!("external_api_requests_total", &labels).increment(1);
    histogram!("external_api_latency_seconds", &labels).record(elapsed_secs);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct CachedBar {
    time: i64,
    open: f64,
    high: f64,
    low: f64,
    close: f64,
    close_time: Option<i64>,
    volume: f64,
}

impl From<&Bar> for CachedBar {
    fn from(bar: &Bar) -> Self {
        Self {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            close_time: bar.close_time,
            volume: bar.volume,
        }
    }
}

impl From<CachedBar> for Bar {
    fn from(bar: CachedBar) -> Self {
        Bar {
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            close_time: bar.close_time,
            volume: bar.volume,
        }
    }
}

#[derive(Debug, sqlx::FromRow)]
pub(super) struct OhlcvRow {
    pub(super) time: i64,
    pub(super) open: f64,
    pub(super) high: f64,
    pub(super) low: f64,
    pub(super) close: f64,
    pub(super) volume: f64,
}

#[derive(Debug, sqlx::FromRow)]
pub(super) struct TickRow {
    pub(super) agg_id: i64,
    pub(super) time: i64,
    pub(super) price: f64,
    pub(super) volume: f64,
}

pub(super) struct CircuitBreaker {
    failures: u32,
    opened_at: Option<Instant>,
    threshold: u32,
    cooldown: StdDuration,
}

impl CircuitBreaker {
    pub(super) fn new(threshold: u32, cooldown: StdDuration) -> Self {
        Self {
            failures: 0,
            opened_at: None,
            threshold: threshold.max(1),
            cooldown,
        }
    }

    pub(super) fn allow(&mut self) -> bool {
        if let Some(opened_at) = self.opened_at {
            if opened_at.elapsed() < self.cooldown {
                return false;
            }
            self.opened_at = None;
            self.failures = 0;
        }
        true
    }

    pub(super) fn record_success(&mut self) {
        self.failures = 0;
        self.opened_at = None;
    }

    pub(super) fn record_failure(&mut self) {
        self.failures = self.failures.saturating_add(1);
        if self.failures >= self.threshold {
            self.opened_at = Some(Instant::now());
        }
    }
}

pub(super) fn should_use_cache(
    start_time: Option<i64>,
    end_time: Option<i64>,
    limit: Option<u32>,
) -> bool {
    if start_time.is_some() || end_time.is_some() {
        return true;
    }
    match limit {
        Some(limit) => limit > REALTIME_CACHE_LIMIT,
        None => true,
    }
}

pub(super) fn should_retry_status(status: reqwest::StatusCode) -> bool {
    status.as_u16() == 429 || status.is_server_error()
}

pub(super) fn retry_after_delay(response: &reqwest::Response) -> Option<StdDuration> {
    let header = response.headers().get(reqwest::header::RETRY_AFTER)?;
    let value = header.to_str().ok()?.trim();
    if value.is_empty() {
        return None;
    }
    if let Ok(seconds) = value.parse::<u64>() {
        return Some(StdDuration::from_secs(seconds.min(60)));
    }
    None
}

pub(super) async fn sleep_with_backoff(attempt: usize, retry_after: Option<StdDuration>) {
    if let Some(delay) = retry_after {
        sleep(delay).await;
        return;
    }
    let base_ms = 200_u64;
    let max_ms = 2_000_u64;
    let exp = 1_u64 << attempt.min(6);
    let mut delay_ms = base_ms.saturating_mul(exp);
    if delay_ms > max_ms {
        delay_ms = max_ms;
    }
    let jitter_ms = rand::thread_rng().gen_range(0..=100);
    delay_ms = delay_ms.saturating_add(jitter_ms);
    sleep(StdDuration::from_millis(delay_ms)).await;
}
