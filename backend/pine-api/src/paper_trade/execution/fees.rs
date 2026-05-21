use super::*;

pub(in crate::paper_trade) fn normalize_fee_config(
    mut config: PaperTradeConfig,
) -> PaperTradeConfig {
    config.maker_fee_bps = sanitize_bps(config.maker_fee_bps);
    config.taker_fee_bps = sanitize_bps(config.taker_fee_bps);
    config.slippage_bps = sanitize_bps(config.slippage_bps);
    config.spread_bps = sanitize_bps(config.spread_bps);
    config.market_impact_bps = sanitize_bps(config.market_impact_bps);
    if !config.volume_participation_rate.is_finite() {
        config.volume_participation_rate = 1.0;
    }
    config.volume_participation_rate = config.volume_participation_rate.clamp(0.0, 1.0);
    config.latency_ms = config.latency_ms.max(0);
    if config.fee_tier_window_ms <= 0 {
        config.fee_tier_window_ms = 30 * 24 * 60 * 60 * 1000;
    }
    for tier in &mut config.fee_tiers {
        if tier.min_volume < 0.0 {
            tier.min_volume = 0.0;
        }
        if tier.maker_fee_bps < 0.0 {
            tier.maker_fee_bps = 0.0;
        }
        if tier.taker_fee_bps < 0.0 {
            tier.taker_fee_bps = 0.0;
        }
    }
    if config.fee_tiers.is_empty() {
        config.fee_tiers.push(PaperFeeTier {
            min_volume: 0.0,
            maker_fee_bps: config.maker_fee_bps.max(0.0),
            taker_fee_bps: config.taker_fee_bps.max(0.0),
        });
    }
    config.fee_tiers.sort_by(|a, b| {
        a.min_volume
            .partial_cmp(&b.min_volume)
            .unwrap_or(Ordering::Equal)
    });
    config
}

pub(in crate::paper_trade) fn select_fee_tier(
    config: &PaperTradeConfig,
    volume: f64,
) -> PaperFeeTierSnapshot {
    let volume = if volume.is_finite() {
        volume.max(0.0)
    } else {
        0.0
    };
    let mut selected = &config.fee_tiers[0];
    for tier in &config.fee_tiers {
        if volume + 1e-12 >= tier.min_volume {
            selected = tier;
        }
    }
    PaperFeeTierSnapshot {
        min_volume: selected.min_volume,
        maker_fee_bps: selected.maker_fee_bps,
        taker_fee_bps: selected.taker_fee_bps,
    }
}

pub(in crate::paper_trade) fn resolve_fee_tier(
    state: &mut PaperTradeState,
    config: &PaperTradeConfig,
    account_id: &str,
    now: i64,
) -> PaperFeeTierSnapshot {
    let metrics = state
        .account_metrics
        .entry(account_id.to_string())
        .or_default();
    metrics.prune(now, config.fee_tier_window_ms);
    select_fee_tier(config, metrics.volume_30d)
}

pub(in crate::paper_trade) fn record_metrics(
    state: &mut PaperTradeState,
    config: &PaperTradeConfig,
    account_id: &str,
    notional: f64,
    fee: f64,
    role: PaperLiquidityRole,
    timestamp: i64,
) {
    if !notional.is_finite() || notional <= 0.0 {
        return;
    }
    let fee = if fee.is_finite() { fee.max(0.0) } else { 0.0 };
    let metrics = state
        .account_metrics
        .entry(account_id.to_string())
        .or_default();
    metrics.record(
        RollingMetricEntry {
            timestamp,
            notional,
            fee,
            role,
        },
        config.fee_tier_window_ms,
    );
}
