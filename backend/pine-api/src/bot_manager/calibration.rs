use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::*;
use crate::repositories::exchange_calibration_repo::ExchangeCalibrationRepository;

const CANCEL_RACE_REASON: &str = "already_filled";
const MAX_RECENT_OBSERVATIONS: usize = 24;

#[derive(Debug, Clone)]
pub(super) struct BotCalibrationContext {
    venue: ExchangeVenue,
    symbol: String,
    timeframe: String,
}

impl BotCalibrationContext {
    pub(super) fn new(
        venue: ExchangeVenue,
        symbol: impl Into<String>,
        timeframe: impl Into<String>,
    ) -> Self {
        Self {
            venue,
            symbol: symbol.into(),
            timeframe: timeframe.into(),
        }
    }

    fn key(&self, liquidity_regime: BotLiquidityRegime) -> BotCalibrationKey {
        BotCalibrationKey {
            venue: self.venue.as_str().to_string(),
            symbol: self.symbol.clone(),
            timeframe: self.timeframe.clone(),
            liquidity_regime: liquidity_regime.as_str().to_string(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum BotLiquidityRegime {
    Unknown,
    Thin,
    Normal,
    Deep,
}

impl BotLiquidityRegime {
    pub(super) fn from_trade(price: f64, volume: f64) -> Self {
        if !price.is_finite() || !volume.is_finite() || price <= 0.0 || volume <= 0.0 {
            return Self::Unknown;
        }
        let notional = price * volume;
        if !notional.is_finite() || notional <= 0.0 {
            Self::Unknown
        } else if notional < 10_000.0 {
            Self::Thin
        } else if notional < 1_000_000.0 {
            Self::Normal
        } else {
            Self::Deep
        }
    }

    pub(super) fn as_str(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Thin => "thin",
            Self::Normal => "normal",
            Self::Deep => "deep",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct BotCalibrationKey {
    pub(super) venue: String,
    pub(super) symbol: String,
    pub(super) timeframe: String,
    pub(super) liquidity_regime: String,
}

impl BotCalibrationKey {
    fn id(&self) -> String {
        format!(
            "{}|{}|{}|{}",
            self.venue, self.symbol, self.timeframe, self.liquidity_regime
        )
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct BotCalibrationObservation {
    pub(super) kind: String,
    pub(super) key: BotCalibrationKey,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) order_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) expected_price: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) actual_price: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) price_diff: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) price_diff_bps: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) latency_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) partial_fill_ratio: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) rejection_reason: Option<String>,
    pub(super) timestamp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct BotCalibrationProfile {
    pub(super) venue: String,
    pub(super) symbol: String,
    pub(super) timeframe: String,
    pub(super) liquidity_regime: String,
    pub(super) observation_count: u64,
    pub(super) fill_count: u64,
    pub(super) rejected_order_count: u64,
    pub(super) partial_fill_count: u64,
    pub(super) cancel_race_count: u64,
    pub(super) replace_race_count: u64,
    pub(super) ack_latency_count: u64,
    pub(super) fill_latency_count: u64,
    pub(super) avg_signed_fill_price_bps: f64,
    pub(super) avg_abs_fill_price_bps: f64,
    pub(super) max_abs_fill_price_bps: f64,
    pub(super) avg_ack_latency_ms: f64,
    pub(super) max_ack_latency_ms: i64,
    pub(super) avg_fill_latency_ms: f64,
    pub(super) max_fill_latency_ms: i64,
    pub(super) avg_partial_fill_ratio: f64,
    pub(super) max_partial_fill_ratio: f64,
    pub(super) rejection_rate: f64,
    pub(super) cancel_race_rate: f64,
    pub(super) replace_race_rate: f64,
    pub(super) updated_at: i64,
}

impl BotCalibrationProfile {
    fn new(key: &BotCalibrationKey) -> Self {
        Self {
            venue: key.venue.clone(),
            symbol: key.symbol.clone(),
            timeframe: key.timeframe.clone(),
            liquidity_regime: key.liquidity_regime.clone(),
            observation_count: 0,
            fill_count: 0,
            rejected_order_count: 0,
            partial_fill_count: 0,
            cancel_race_count: 0,
            replace_race_count: 0,
            ack_latency_count: 0,
            fill_latency_count: 0,
            avg_signed_fill_price_bps: 0.0,
            avg_abs_fill_price_bps: 0.0,
            max_abs_fill_price_bps: 0.0,
            avg_ack_latency_ms: 0.0,
            max_ack_latency_ms: 0,
            avg_fill_latency_ms: 0.0,
            max_fill_latency_ms: 0,
            avg_partial_fill_ratio: 0.0,
            max_partial_fill_ratio: 0.0,
            rejection_rate: 0.0,
            cancel_race_rate: 0.0,
            replace_race_rate: 0.0,
            updated_at: 0,
        }
    }

    fn record(&mut self, observation: &BotCalibrationObservation) {
        let previous_observations = self.observation_count;
        self.observation_count = self.observation_count.saturating_add(1);
        self.updated_at = self.updated_at.max(observation.timestamp);

        match observation.kind.as_str() {
            "fill_price" => {
                if let Some(price_diff_bps) = observation.price_diff_bps {
                    let previous_fills = self.fill_count;
                    self.fill_count = self.fill_count.saturating_add(1);
                    update_average(
                        &mut self.avg_signed_fill_price_bps,
                        previous_fills,
                        price_diff_bps,
                    );
                    update_average(
                        &mut self.avg_abs_fill_price_bps,
                        previous_fills,
                        price_diff_bps.abs(),
                    );
                    self.max_abs_fill_price_bps =
                        self.max_abs_fill_price_bps.max(price_diff_bps.abs());
                }
                if let Some(latency_ms) = observation.latency_ms {
                    self.record_fill_latency(latency_ms);
                }
            }
            "partial_fill" => {
                if let Some(ratio) = observation.partial_fill_ratio {
                    let previous_partials = self.partial_fill_count;
                    self.partial_fill_count = self.partial_fill_count.saturating_add(1);
                    update_average(
                        &mut self.avg_partial_fill_ratio,
                        previous_partials,
                        ratio.clamp(0.0, 1.0),
                    );
                    self.max_partial_fill_ratio = self.max_partial_fill_ratio.max(ratio);
                }
            }
            "order_rejected" => {
                self.rejected_order_count = self.rejected_order_count.saturating_add(1);
            }
            "cancel_race" => {
                self.cancel_race_count = self.cancel_race_count.saturating_add(1);
            }
            "replace_race" => {
                self.replace_race_count = self.replace_race_count.saturating_add(1);
            }
            "ack_latency" => {
                if let Some(latency_ms) = observation.latency_ms {
                    self.record_ack_latency(latency_ms);
                }
            }
            _ => {}
        }

        let denominator = previous_observations.saturating_add(1).max(1) as f64;
        self.rejection_rate = self.rejected_order_count as f64 / denominator;
        self.cancel_race_rate = self.cancel_race_count as f64 / denominator;
        self.replace_race_rate = self.replace_race_count as f64 / denominator;
    }

    fn record_ack_latency(&mut self, latency_ms: i64) {
        if latency_ms < 0 {
            return;
        }
        let previous = self.ack_latency_count;
        self.ack_latency_count = self.ack_latency_count.saturating_add(1);
        update_average(&mut self.avg_ack_latency_ms, previous, latency_ms as f64);
        self.max_ack_latency_ms = self.max_ack_latency_ms.max(latency_ms);
    }

    fn record_fill_latency(&mut self, latency_ms: i64) {
        if latency_ms < 0 {
            return;
        }
        let previous = self.fill_latency_count;
        self.fill_latency_count = self.fill_latency_count.saturating_add(1);
        update_average(&mut self.avg_fill_latency_ms, previous, latency_ms as f64);
        self.max_fill_latency_ms = self.max_fill_latency_ms.max(latency_ms);
    }
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub(super) struct BotCalibrationState {
    #[serde(default)]
    pub(super) profiles: std::collections::BTreeMap<String, BotCalibrationProfile>,
    #[serde(default)]
    pub(super) recent_observations: Vec<BotCalibrationObservation>,
}

impl BotCalibrationState {
    pub(super) fn is_empty(&self) -> bool {
        self.profiles.is_empty() && self.recent_observations.is_empty()
    }

    pub(super) fn to_json(&self) -> serde_json::Value {
        let profiles = self
            .profiles
            .values()
            .cloned()
            .collect::<Vec<BotCalibrationProfile>>();
        let active_profile = self
            .profiles
            .values()
            .max_by_key(|profile| profile.updated_at)
            .cloned();
        let last_observation = self.recent_observations.last().cloned();
        json!({
            "profiles": profiles,
            "active_profile": active_profile,
            "last_observation": last_observation,
        })
    }

    fn record(&mut self, observation: BotCalibrationObservation) -> BotCalibrationProfile {
        let key = observation.key.id();
        let profile = self
            .profiles
            .entry(key)
            .or_insert_with(|| BotCalibrationProfile::new(&observation.key));
        profile.record(&observation);
        self.recent_observations.push(observation);
        if self.recent_observations.len() > MAX_RECENT_OBSERVATIONS {
            let drop_count = self.recent_observations.len() - MAX_RECENT_OBSERVATIONS;
            self.recent_observations.drain(0..drop_count);
        }
        profile.clone()
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) async fn record_calibration_for_order(
    calibration_repo: &ExchangeCalibrationRepository,
    bot_repo: &BotRepository,
    bot_id: Uuid,
    run_id: Option<Uuid>,
    stats: &mut BotRuntimeStats,
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    order: &PaperOrder,
    reference_price: f64,
    reference_time: i64,
) {
    let Some(observation) = rejected_order_observation(
        context,
        liquidity_regime,
        order,
        reference_price,
        reference_time,
    ) else {
        return;
    };
    persist_observation(
        calibration_repo,
        bot_repo,
        bot_id,
        run_id,
        stats,
        observation,
    )
    .await;
}

#[allow(clippy::too_many_arguments)]
pub(super) async fn record_calibration_for_update(
    calibration_repo: &ExchangeCalibrationRepository,
    bot_repo: &BotRepository,
    bot_id: Uuid,
    run_id: Option<Uuid>,
    stats: &mut BotRuntimeStats,
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    update: &PaperMarketUpdate,
    bot_order_ids: &HashSet<String>,
    bot_orders: &HashMap<String, BotOrderMeta>,
    reference_price: f64,
    reference_time: i64,
) {
    let observations = observations_from_update(
        context,
        liquidity_regime,
        update,
        bot_order_ids,
        bot_orders,
        reference_price,
        reference_time,
    );
    for observation in observations {
        persist_observation(
            calibration_repo,
            bot_repo,
            bot_id,
            run_id,
            stats,
            observation,
        )
        .await;
    }
}

#[allow(clippy::too_many_arguments)]
fn observations_from_update(
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    update: &PaperMarketUpdate,
    bot_order_ids: &HashSet<String>,
    bot_orders: &HashMap<String, BotOrderMeta>,
    reference_price: f64,
    reference_time: i64,
) -> Vec<BotCalibrationObservation> {
    let mut observations = Vec::new();
    let mut seen = HashSet::new();

    for event in &update.events {
        if !bot_order_ids.contains(&event.order_id) {
            continue;
        }
        let Some(meta) = bot_orders.get(&event.order_id) else {
            continue;
        };
        match event.kind {
            crate::paper_trade::PaperOrderEventKind::Accepted => {
                if let Some(latency_ms) = non_negative_latency(meta.created_at, event.timestamp) {
                    push_once(
                        &mut observations,
                        &mut seen,
                        lifecycle_observation(
                            context,
                            liquidity_regime,
                            "ack_latency",
                            &event.order_id,
                            Some(latency_ms),
                            None,
                            event.timestamp,
                        ),
                    );
                }
            }
            crate::paper_trade::PaperOrderEventKind::Rejected => {
                push_once(
                    &mut observations,
                    &mut seen,
                    rejection_observation(
                        context,
                        liquidity_regime,
                        &event.order_id,
                        meta.expected_price(reference_price),
                        event.reason.clone(),
                        event.timestamp,
                    ),
                );
            }
            crate::paper_trade::PaperOrderEventKind::CancelRejected => {
                if event.reason.as_deref() == Some(CANCEL_RACE_REASON) {
                    push_once(
                        &mut observations,
                        &mut seen,
                        lifecycle_observation(
                            context,
                            liquidity_regime,
                            "cancel_race",
                            &event.order_id,
                            non_negative_latency(meta.created_at, event.timestamp),
                            event.reason.clone(),
                            event.timestamp,
                        ),
                    );
                }
            }
            crate::paper_trade::PaperOrderEventKind::ReplaceRejected => {
                if event.reason.as_deref() == Some(CANCEL_RACE_REASON) {
                    push_once(
                        &mut observations,
                        &mut seen,
                        lifecycle_observation(
                            context,
                            liquidity_regime,
                            "replace_race",
                            &event.order_id,
                            non_negative_latency(meta.created_at, event.timestamp),
                            event.reason.clone(),
                            event.timestamp,
                        ),
                    );
                }
            }
            _ => {}
        }
    }

    for order in &update.orders {
        if !bot_order_ids.contains(&order.id) {
            continue;
        }
        if order.status == PaperOrderStatus::PartiallyFilled && order.qty > 0.0 {
            push_once(
                &mut observations,
                &mut seen,
                partial_fill_observation(
                    context,
                    liquidity_regime,
                    order,
                    order.updated_at.max(reference_time),
                ),
            );
        } else if order.status == PaperOrderStatus::Rejected {
            let Some(meta) = bot_orders.get(&order.id) else {
                continue;
            };
            push_once(
                &mut observations,
                &mut seen,
                rejection_observation(
                    context,
                    liquidity_regime,
                    &order.id,
                    meta.expected_price(reference_price),
                    order.rejection_reason.clone(),
                    order.updated_at.max(reference_time),
                ),
            );
        }
    }

    for fill in &update.fills {
        if !bot_order_ids.contains(&fill.order_id) {
            continue;
        }
        let Some(meta) = bot_orders.get(&fill.order_id) else {
            continue;
        };
        let Some(expected_price) = meta.expected_price(reference_price) else {
            continue;
        };
        if expected_price <= 0.0 || !expected_price.is_finite() || !fill.price.is_finite() {
            continue;
        }
        let price_diff = fill.price - expected_price;
        let price_diff_bps = price_diff / expected_price * 10_000.0;
        push_once(
            &mut observations,
            &mut seen,
            BotCalibrationObservation {
                kind: "fill_price".to_string(),
                key: context.key(liquidity_regime),
                order_id: Some(fill.order_id.clone()),
                expected_price: Some(expected_price),
                actual_price: Some(fill.price),
                price_diff: Some(price_diff),
                price_diff_bps: Some(price_diff_bps),
                latency_ms: non_negative_latency(meta.created_at, fill.timestamp),
                partial_fill_ratio: None,
                rejection_reason: None,
                timestamp: fill.timestamp,
            },
        );
    }

    observations
}

fn rejected_order_observation(
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    order: &PaperOrder,
    reference_price: f64,
    reference_time: i64,
) -> Option<BotCalibrationObservation> {
    if order.status != PaperOrderStatus::Rejected {
        return None;
    }
    Some(rejection_observation(
        context,
        liquidity_regime,
        &order.id,
        BotOrderMeta::from_order(order).expected_price(reference_price),
        order.rejection_reason.clone(),
        order.updated_at.max(reference_time),
    ))
}

fn rejection_observation(
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    order_id: &str,
    expected_price: Option<f64>,
    reason: Option<String>,
    timestamp: i64,
) -> BotCalibrationObservation {
    BotCalibrationObservation {
        kind: "order_rejected".to_string(),
        key: context.key(liquidity_regime),
        order_id: Some(order_id.to_string()),
        expected_price,
        actual_price: None,
        price_diff: None,
        price_diff_bps: None,
        latency_ms: None,
        partial_fill_ratio: None,
        rejection_reason: reason,
        timestamp,
    }
}

fn partial_fill_observation(
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    order: &PaperOrder,
    timestamp: i64,
) -> BotCalibrationObservation {
    BotCalibrationObservation {
        kind: "partial_fill".to_string(),
        key: context.key(liquidity_regime),
        order_id: Some(order.id.clone()),
        expected_price: order.price.or(order.stop_price),
        actual_price: order.avg_fill_price,
        price_diff: None,
        price_diff_bps: None,
        latency_ms: non_negative_latency(order.created_at, timestamp),
        partial_fill_ratio: Some((order.filled_qty / order.qty).clamp(0.0, 1.0)),
        rejection_reason: None,
        timestamp,
    }
}

fn lifecycle_observation(
    context: &BotCalibrationContext,
    liquidity_regime: BotLiquidityRegime,
    kind: &str,
    order_id: &str,
    latency_ms: Option<i64>,
    reason: Option<String>,
    timestamp: i64,
) -> BotCalibrationObservation {
    BotCalibrationObservation {
        kind: kind.to_string(),
        key: context.key(liquidity_regime),
        order_id: Some(order_id.to_string()),
        expected_price: None,
        actual_price: None,
        price_diff: None,
        price_diff_bps: None,
        latency_ms,
        partial_fill_ratio: None,
        rejection_reason: reason,
        timestamp,
    }
}

fn push_once(
    observations: &mut Vec<BotCalibrationObservation>,
    seen: &mut HashSet<String>,
    observation: BotCalibrationObservation,
) {
    let key = format!(
        "{}|{}|{}",
        observation.kind,
        observation.order_id.as_deref().unwrap_or(""),
        observation.timestamp
    );
    if seen.insert(key) {
        observations.push(observation);
    }
}

async fn persist_observation(
    calibration_repo: &ExchangeCalibrationRepository,
    bot_repo: &BotRepository,
    bot_id: Uuid,
    run_id: Option<Uuid>,
    stats: &mut BotRuntimeStats,
    observation: BotCalibrationObservation,
) {
    let profile = stats.calibration.record(observation.clone());
    let profile_json = serde_json::to_value(&profile).unwrap_or_else(|_| json!({}));
    let _ = calibration_repo
        .upsert_profile(
            &profile.venue,
            &profile.symbol,
            &profile.timeframe,
            &profile.liquidity_regime,
            profile.observation_count,
            profile_json,
        )
        .await;
    log_bot_event(
        bot_repo,
        bot_id,
        run_id,
        "info",
        "exchange_drift_observed",
        serde_json::to_value(&observation).unwrap_or_else(|_| json!({})),
    )
    .await;
}

fn non_negative_latency(start: i64, end: i64) -> Option<i64> {
    if start > 0 && end >= start {
        Some(end - start)
    } else {
        None
    }
}

fn update_average(average: &mut f64, previous_count: u64, value: f64) {
    if !value.is_finite() {
        return;
    }
    let next_count = previous_count.saturating_add(1) as f64;
    *average += (value - *average) / next_count;
}

impl BotOrderMeta {
    fn from_order(order: &PaperOrder) -> Self {
        Self {
            side: order.side,
            order_type: order.order_type,
            qty: order.qty,
            price: order.price,
            stop_price: order.stop_price,
            created_at: order.created_at,
        }
    }

    fn expected_price(&self, reference_price: f64) -> Option<f64> {
        match self.order_type {
            PaperOrderType::Market => finite_positive(reference_price),
            PaperOrderType::Limit => self.price.and_then(finite_positive),
            PaperOrderType::Stop => self.stop_price.and_then(finite_positive),
            PaperOrderType::StopLimit => self.price.or(self.stop_price).and_then(finite_positive),
        }
    }
}

fn finite_positive(value: f64) -> Option<f64> {
    if value.is_finite() && value > 0.0 {
        Some(value)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn context() -> BotCalibrationContext {
        BotCalibrationContext::new(ExchangeVenue::Paper, "BTCUSDT", "1m")
    }

    #[test]
    fn fill_observation_records_signed_and_absolute_price_drift() {
        let mut state = BotCalibrationState::default();
        let observation = BotCalibrationObservation {
            kind: "fill_price".to_string(),
            key: context().key(BotLiquidityRegime::Normal),
            order_id: Some("order-1".to_string()),
            expected_price: Some(100.0),
            actual_price: Some(101.0),
            price_diff: Some(1.0),
            price_diff_bps: Some(100.0),
            latency_ms: Some(250),
            partial_fill_ratio: None,
            rejection_reason: None,
            timestamp: 1_000,
        };

        let profile = state.record(observation);

        assert_eq!(profile.fill_count, 1);
        assert_eq!(profile.fill_latency_count, 1);
        assert_eq!(profile.avg_signed_fill_price_bps, 100.0);
        assert_eq!(profile.avg_abs_fill_price_bps, 100.0);
        assert_eq!(profile.max_fill_latency_ms, 250);
    }

    #[test]
    fn update_observations_detect_cancel_and_replace_races() {
        let mut bot_order_ids = HashSet::new();
        bot_order_ids.insert("order-1".to_string());
        bot_order_ids.insert("order-2".to_string());
        let mut bot_orders = HashMap::new();
        bot_orders.insert(
            "order-1".to_string(),
            BotOrderMeta {
                side: PaperSide::Buy,
                order_type: PaperOrderType::Limit,
                qty: 1.0,
                price: Some(100.0),
                stop_price: None,
                created_at: 1_000,
            },
        );
        bot_orders.insert(
            "order-2".to_string(),
            BotOrderMeta {
                side: PaperSide::Sell,
                order_type: PaperOrderType::Stop,
                qty: 1.0,
                price: None,
                stop_price: Some(90.0),
                created_at: 1_000,
            },
        );
        let update = PaperMarketUpdate {
            fills: Vec::new(),
            orders: Vec::new(),
            positions: Vec::new(),
            accounts: Vec::new(),
            market_gaps: Vec::new(),
            events: vec![
                crate::paper_trade::PaperOrderEvent {
                    id: "event-1".to_string(),
                    order_id: "order-1".to_string(),
                    account_id: "account".to_string(),
                    symbol: "BTCUSDT".to_string(),
                    kind: crate::paper_trade::PaperOrderEventKind::CancelRejected,
                    status: PaperOrderStatus::Filled,
                    lifecycle: crate::paper_trade::PaperOrderLifecycle::Filled,
                    reason: Some(CANCEL_RACE_REASON.to_string()),
                    previous_order_id: None,
                    replacement_order_id: None,
                    timestamp: 1_500,
                },
                crate::paper_trade::PaperOrderEvent {
                    id: "event-2".to_string(),
                    order_id: "order-2".to_string(),
                    account_id: "account".to_string(),
                    symbol: "BTCUSDT".to_string(),
                    kind: crate::paper_trade::PaperOrderEventKind::ReplaceRejected,
                    status: PaperOrderStatus::Filled,
                    lifecycle: crate::paper_trade::PaperOrderLifecycle::Filled,
                    reason: Some(CANCEL_RACE_REASON.to_string()),
                    previous_order_id: None,
                    replacement_order_id: None,
                    timestamp: 1_700,
                },
            ],
        };

        let observations = observations_from_update(
            &context(),
            BotLiquidityRegime::Normal,
            &update,
            &bot_order_ids,
            &bot_orders,
            100.0,
            1_700,
        );

        assert!(observations
            .iter()
            .any(|observation| observation.kind == "cancel_race"));
        assert!(observations
            .iter()
            .any(|observation| observation.kind == "replace_race"));
    }
}
