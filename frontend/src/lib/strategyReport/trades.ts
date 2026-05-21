import type { StrategyProperties } from '../../store/appStore'
import { normalizeStrategyTradeDirection } from '../strategyTradeFormat'
import { EPSILON, mean, safeRatio, sum } from './math'
import type { Direction, Trade, TradeBreakdown } from './types'

export const normalizeDirection = (value?: string | null): Direction =>
  normalizeStrategyTradeDirection(value)

const tradeNotional = (trade: Trade) => {
  const value = trade.entryPrice * trade.qty
  return Number.isFinite(value) ? Math.abs(value) : null
}

const tradeExitNotional = (trade: Trade) => {
  const value = trade.exitPrice * trade.qty
  return Number.isFinite(value) ? Math.abs(value) : null
}

export const estimateCommission = (trades: Trade[], properties: StrategyProperties | null) => {
  if (!properties || !Number.isFinite(properties.commission) || properties.commission <= 0) return 0
  if (properties.commissionType === '%') {
    return trades.reduce((total, trade) => {
      const entryValue = tradeNotional(trade) ?? 0
      const exitValue = tradeExitNotional(trade) ?? 0
      return total + ((entryValue + exitValue) * properties.commission) / 100
    }, 0)
  }
  return trades.length * properties.commission * 2
}

export const buildTradeBreakdown = (trades: Trade[]) => {
  const finitePnlTrades = trades.filter((trade) => Number.isFinite(trade.pnl))
  const winningTrades = finitePnlTrades.filter((trade) => trade.pnl > 0)
  const losingTrades = finitePnlTrades.filter((trade) => trade.pnl < 0)
  const pnlValues = finitePnlTrades.map((trade) => trade.pnl)
  const grossProfit = sum(winningTrades.map((trade) => trade.pnl))
  const grossLossAbs = Math.abs(sum(losingTrades.map((trade) => trade.pnl)))
  const avgWin = mean(winningTrades.map((trade) => trade.pnl))
  const avgLossAbs = mean(losingTrades.map((trade) => Math.abs(trade.pnl)))

  const winPercents = finitePnlTrades
    .map((trade) => {
      if (trade.pnl <= 0) return null
      const notional = tradeNotional(trade)
      if (notional === null || notional <= EPSILON) return null
      return (trade.pnl / notional) * 100
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))

  const lossPercents = finitePnlTrades
    .map((trade) => {
      if (trade.pnl >= 0) return null
      const notional = tradeNotional(trade)
      if (notional === null || notional <= EPSILON) return null
      return Math.abs((trade.pnl / notional) * 100)
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))

  const durations = trades
    .map((trade) => {
      const bars = trade.exitBar - trade.entryBar
      return Number.isFinite(bars) && bars >= 0 ? bars : null
    })
    .filter((value): value is number => value !== null)
  const winningDurations = winningTrades
    .map((trade) => {
      const bars = trade.exitBar - trade.entryBar
      return Number.isFinite(bars) && bars >= 0 ? bars : null
    })
    .filter((value): value is number => value !== null)
  const losingDurations = losingTrades
    .map((trade) => {
      const bars = trade.exitBar - trade.entryBar
      return Number.isFinite(bars) && bars >= 0 ? bars : null
    })
    .filter((value): value is number => value !== null)

  const positionValues = trades
    .map(tradeNotional)
    .filter((value): value is number => value !== null)

  const largestWinningTrade = winningTrades.reduce<number | null>(
    (best, trade) => (best === null || trade.pnl > best ? trade.pnl : best),
    null,
  )
  const largestLosingTrade = losingTrades.reduce<number | null>(
    (best, trade) => (best === null || trade.pnl < best ? trade.pnl : best),
    null,
  )

  return {
    totalTrades: trades.length,
    winningTrades: winningTrades.length,
    losingTrades: losingTrades.length,
    grossProfit,
    grossLossAbs,
    netProfit: sum(pnlValues),
    winRate: safeRatio(winningTrades.length * 100, trades.length),
    profitFactor: safeRatio(grossProfit, grossLossAbs),
    avgPnl: mean(pnlValues),
    avgWinningTrade: avgWin,
    avgLosingTrade: avgLossAbs,
    avgWinLossRatio:
      avgWin !== null && avgLossAbs !== null ? safeRatio(avgWin, avgLossAbs) : null,
    largestWinningTrade,
    largestWinningTradePercent:
      largestWinningTrade === null ? null : Math.max(...winPercents, 0),
    largestWinnerShareOfGrossProfit:
      largestWinningTrade === null ? null : safeRatio(largestWinningTrade * 100, grossProfit),
    largestLosingTrade: largestLosingTrade === null ? null : Math.abs(largestLosingTrade),
    largestLosingTradePercent:
      largestLosingTrade === null ? null : Math.max(...lossPercents, 0),
    largestLoserShareOfGrossLoss:
      largestLosingTrade === null
        ? null
        : safeRatio(Math.abs(largestLosingTrade) * 100, grossLossAbs),
    avgBarsInTrades: mean(durations),
    avgBarsInWinningTrades: mean(winningDurations),
    avgBarsInLosingTrades: mean(losingDurations),
    avgPositionValue: mean(positionValues),
    maxPositionValue: positionValues.length ? Math.max(...positionValues) : null,
  } satisfies TradeBreakdown
}
