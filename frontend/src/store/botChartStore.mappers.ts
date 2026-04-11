import type { MetricsResponse } from '../lib/api'
import type { BacktestResult } from './appStore'

type StrategyTradeLike = {
  entry_bar?: unknown
  entry_time?: unknown
  entry_price?: unknown
  entry_equity?: unknown
  exit_bar?: unknown
  exit_time?: unknown
  exit_price?: unknown
  qty?: unknown
  direction?: unknown
  pnl?: unknown
  commission?: unknown
  entry_id?: unknown
  exit_id?: unknown
  entry_comment?: unknown
  exit_comment?: unknown
  max_drawdown?: unknown
  max_drawdown_percent?: unknown
  max_runup?: unknown
  max_runup_percent?: unknown
}

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export const mapStrategyTrades = (strategyState: unknown): BacktestResult['trades'] | null => {
  if (!strategyState || typeof strategyState !== 'object') return null
  const trades = (strategyState as { trades?: unknown }).trades
  if (!Array.isArray(trades)) return null
  const mapped = trades
    .map((raw) => {
      const trade = raw as StrategyTradeLike
      const entryBar = asFiniteNumber(trade.entry_bar)
      const exitBar = asFiniteNumber(trade.exit_bar)
      const entryPrice = asFiniteNumber(trade.entry_price)
      const exitPrice = asFiniteNumber(trade.exit_price)
      if (entryBar === null || exitBar === null || entryPrice === null || exitPrice === null) {
        return null
      }
      const entryTime = asFiniteNumber(trade.entry_time)
      const exitTime = asFiniteNumber(trade.exit_time)
      const entryEquity = asFiniteNumber(trade.entry_equity) ?? 0
      const qty = asFiniteNumber(trade.qty) ?? 0
      const pnl = asFiniteNumber(trade.pnl) ?? 0
      const commission = asFiniteNumber(trade.commission) ?? 0
      const maxDrawdown = asFiniteNumber(trade.max_drawdown) ?? 0
      const maxDrawdownPercent = asFiniteNumber(trade.max_drawdown_percent) ?? 0
      const maxRunup = asFiniteNumber(trade.max_runup) ?? 0
      const maxRunupPercent = asFiniteNumber(trade.max_runup_percent) ?? 0
      const direction =
        typeof trade.direction === 'string' && trade.direction.length > 0
          ? trade.direction
          : String(trade.direction ?? 'Long')
      const entryId =
        typeof trade.entry_id === 'string' && trade.entry_id.length > 0
          ? trade.entry_id
          : `${Math.round(entryBar)}:${Math.round(exitBar)}:${direction}`
      const exitId = typeof trade.exit_id === 'string' && trade.exit_id.length > 0 ? trade.exit_id : null
      const entryComment =
        typeof trade.entry_comment === 'string' && trade.entry_comment.length > 0
          ? trade.entry_comment
          : null
      const exitComment =
        typeof trade.exit_comment === 'string' && trade.exit_comment.length > 0
          ? trade.exit_comment
          : null
      return {
        entryBar: Math.round(entryBar),
        entryTime: entryTime ?? Number.NaN,
        entryPrice,
        entryEquity,
        exitBar: Math.round(exitBar),
        exitTime: exitTime ?? Number.NaN,
        exitPrice,
        qty,
        direction,
        pnl,
        commission,
        entryId,
        exitId,
        entryComment,
        exitComment,
        maxDrawdown,
        maxDrawdownPercent,
        maxRunup,
        maxRunupPercent,
        id: entryId,
      }
    })
    .filter((trade): trade is BacktestResult['trades'][number] => Boolean(trade))
  return mapped
}

export const mapMetrics = (metrics: MetricsResponse | null | undefined): BacktestResult['metrics'] => {
  if (!metrics) return null
  return {
    netProfit: metrics.net_profit || 0,
    netProfitPercent: metrics.net_profit_percent || 0,
    grossProfit: metrics.gross_profit || 0,
    grossLoss: metrics.gross_loss || 0,
    totalTrades: metrics.total_trades || 0,
    winningTrades: metrics.winning_trades || 0,
    losingTrades: metrics.losing_trades || 0,
    winRate: metrics.win_rate || 0,
    profitFactor: metrics.profit_factor || 0,
    maxDrawdown: metrics.max_drawdown || 0,
    maxDrawdownPercent: metrics.max_drawdown_percent || 0,
    sharpeRatio: metrics.sharpe_ratio || 0,
  }
}
