use pine_runtime::strategy::{StrategyMetrics, Trade};

use super::*;

pub(super) fn project_metrics(metrics: StrategyMetrics) -> MetricsResponse {
    MetricsResponse {
        net_profit: metrics.net_profit,
        net_profit_percent: metrics.net_profit_percent,
        gross_profit: metrics.gross_profit,
        gross_loss: metrics.gross_loss,
        total_trades: metrics.total_trades,
        winning_trades: metrics.winning_trades,
        losing_trades: metrics.losing_trades,
        win_rate: metrics.win_rate,
        profit_factor: metrics.profit_factor,
        max_drawdown: metrics.max_drawdown,
        max_drawdown_percent: metrics.max_drawdown_percent,
        sharpe_ratio: metrics.sharpe_ratio,
    }
}

pub(super) fn project_trades(trades: Vec<Trade>, mintick: Option<f64>) -> Vec<TradeResponse> {
    trades
        .into_iter()
        .map(|trade| project_trade(trade, mintick))
        .collect()
}

fn project_trade(trade: Trade, mintick: Option<f64>) -> TradeResponse {
    TradeResponse {
        entry_bar: trade.entry_bar,
        entry_time: trade.entry_time,
        entry_price: round_to_mintick(trade.entry_price, mintick),
        entry_equity: trade.entry_equity,
        exit_bar: trade.exit_bar,
        exit_time: trade.exit_time,
        exit_price: round_to_mintick(trade.exit_price, mintick),
        qty: trade.qty,
        direction: format!("{:?}", trade.direction),
        pnl: trade.pnl,
        commission: trade.commission,
        entry_id: trade.entry_id.clone(),
        exit_id: trade.exit_id.clone(),
        entry_comment: trade.entry_comment.clone(),
        exit_comment: trade.exit_comment.clone(),
        max_drawdown: trade.max_drawdown,
        max_drawdown_percent: trade_percent_of_notional(
            trade.max_drawdown,
            trade.entry_price,
            trade.qty,
        ),
        max_runup: trade.max_runup,
        max_runup_percent: trade_percent_of_notional(trade.max_runup, trade.entry_price, trade.qty),
        id: trade.entry_id,
    }
}
