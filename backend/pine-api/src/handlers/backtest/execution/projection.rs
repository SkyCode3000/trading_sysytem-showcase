use pine_runtime::strategy::{OpenTrade, StrategyMetrics, Trade};

use crate::handlers::backtest::types::OpenTradeResponse;

use super::*;

fn finite_or_zero(value: f64) -> f64 {
    value.is_finite().then_some(value).unwrap_or(0.0)
}

pub(super) struct ProjectedTradeSets {
    pub(super) closed: Vec<TradeResponse>,
    pub(super) open: Vec<OpenTradeResponse>,
}

pub(super) fn project_optional_metrics(
    metrics: Option<StrategyMetrics>,
) -> Option<MetricsResponse> {
    metrics.map(project_metrics)
}

pub(super) fn project_metrics(metrics: StrategyMetrics) -> MetricsResponse {
    MetricsResponse {
        net_profit: finite_or_zero(metrics.net_profit),
        net_profit_percent: finite_or_zero(metrics.net_profit_percent),
        gross_profit: finite_or_zero(metrics.gross_profit),
        gross_loss: finite_or_zero(metrics.gross_loss),
        total_trades: metrics.total_trades,
        winning_trades: metrics.winning_trades,
        losing_trades: metrics.losing_trades,
        win_rate: finite_or_zero(metrics.win_rate),
        profit_factor: finite_or_zero(metrics.profit_factor),
        max_drawdown: finite_or_zero(metrics.max_drawdown),
        max_drawdown_percent: finite_or_zero(metrics.max_drawdown_percent),
        sharpe_ratio: finite_or_zero(metrics.sharpe_ratio),
    }
}

pub(super) fn project_trades(trades: Vec<Trade>, mintick: Option<f64>) -> Vec<TradeResponse> {
    trades
        .into_iter()
        .map(|trade| project_trade(trade, mintick))
        .collect()
}

pub(super) fn project_open_trades(
    trades: Vec<OpenTrade>,
    mintick: Option<f64>,
) -> Vec<OpenTradeResponse> {
    trades
        .into_iter()
        .map(|trade| project_open_trade(trade, mintick))
        .collect()
}

pub(super) fn project_trade_sets(
    trades: Vec<Trade>,
    open_trades: Vec<OpenTrade>,
    mintick: Option<f64>,
) -> ProjectedTradeSets {
    ProjectedTradeSets {
        closed: project_trades(trades, mintick),
        open: project_open_trades(open_trades, mintick),
    }
}

fn project_trade(trade: Trade, mintick: Option<f64>) -> TradeResponse {
    TradeResponse {
        entry_bar: trade.entry_bar,
        entry_time: trade.entry_time,
        entry_price: finite_or_zero(round_to_mintick(trade.entry_price, mintick)),
        entry_equity: finite_or_zero(trade.entry_equity),
        exit_bar: trade.exit_bar,
        exit_time: trade.exit_time,
        exit_price: finite_or_zero(round_to_mintick(trade.exit_price, mintick)),
        qty: finite_or_zero(trade.qty),
        direction: format!("{:?}", trade.direction),
        pnl: finite_or_zero(trade.pnl),
        commission: finite_or_zero(trade.commission),
        entry_id: trade.entry_id.clone(),
        exit_id: trade.exit_id.clone(),
        entry_comment: trade.entry_comment.clone(),
        exit_comment: trade.exit_comment.clone(),
        max_drawdown: finite_or_zero(trade.max_drawdown),
        max_drawdown_percent: finite_or_zero(trade_percent_of_notional(
            trade.max_drawdown,
            trade.entry_price,
            trade.qty,
        )),
        max_runup: finite_or_zero(trade.max_runup),
        max_runup_percent: finite_or_zero(trade_percent_of_notional(
            trade.max_runup,
            trade.entry_price,
            trade.qty,
        )),
        id: trade.entry_id,
    }
}

fn project_open_trade(trade: OpenTrade, mintick: Option<f64>) -> OpenTradeResponse {
    OpenTradeResponse {
        entry_bar: trade.entry_bar,
        entry_time: trade.entry_time,
        entry_price: finite_or_zero(round_to_mintick(trade.entry_price, mintick)),
        entry_equity: finite_or_zero(trade.entry_equity),
        qty: finite_or_zero(trade.qty),
        direction: format!("{:?}", trade.direction),
        pnl: finite_or_zero(trade.profit),
        commission: finite_or_zero(trade.commission),
        entry_id: trade.entry_id.clone(),
        entry_comment: trade.entry_comment.clone(),
        max_drawdown: finite_or_zero(trade.max_drawdown),
        max_drawdown_percent: finite_or_zero(trade.max_drawdown_percent),
        max_runup: finite_or_zero(trade.max_runup),
        max_runup_percent: finite_or_zero(trade.max_runup_percent),
        id: trade.entry_id,
    }
}
