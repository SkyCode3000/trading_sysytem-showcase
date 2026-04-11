import type { StrategyProperties } from '../../store/appStore'
import { EPSILON, mean, safeRatio, sum } from './math'
import type { Direction, Trade, TradeBreakdown } from './types'

export const normalizeDirection = (value?: string | null): Direction =>
  value?.toLowerCase() === 'short' ? 'short' : 'long'

export const estimateCommission = (trades: Trade[], properties: StrategyProperties | null) => {
  if (!properties || !Number.isFinite(properties.commission) || properties.commission <= 0) return 0
  if (properties.commissionType === '%') {
    return trades.reduce((total, trade) => {
      const entryValue = Math.abs(trade.entryPrice * trade.qty)
      const exitValue = Math.abs(trade.exitPrice * trade.qty)
      return total + ((entryValue + exitValue) * properties.commission) / 100
    }, 0)
  }
  return trades.length * properties.commission * 2
}

export const buildTradeBreakdown = (trades: Trade[]) => {
  const winningTrades = trades.filter((trade) => trade.pnl > 0)
  const losingTrades = trades.filter((trade) => trade.pnl < 0)
  const pnlValues = trades.map((trade) => trade.pnl)
  const grossProfit = sum(winningTrades.map((trade) => trade.pnl))
  const grossLossAbs = Math.abs(sum(losingTrades.map((trade) => trade.pnl)))
  const avgWin = mean(winningTrades.map((trade) => trade.pnl))
  const avgLossAbs = mean(losingTrades.map((trade) => Math.abs(trade.pnl)))

  const winPercents = trades
    .map((trade) => {
      if (trade.pnl <= 0) return null
      const notional = Math.abs(trade.entryPrice * trade.qty)
      if (notional <= EPSILON) return null
      return (trade.pnl / notional) * 100
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))

  const lossPercents = trades
    .map((trade) => {
      if (trade.pnl >= 0) return null
      const notional = Math.abs(trade.entryPrice * trade.qty)
      if (notional <= EPSILON) return null
      return Math.abs((trade.pnl / notional) * 100)
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))

  const durations = trades
    .map((trade) => {
      const bars = trade.exitBar - trade.entryBar
      return Number.isFinite(bars) && bars >= 0 ? bars : null
    })
    .filter((value): value is number => value !== null)
  const winningDurations = trades
    .filter((trade) => trade.pnl > 0)
    .map((trade) => {
      const bars = trade.exitBar - trade.entryBar
      return Number.isFinite(bars) && bars >= 0 ? bars : null
    })
    .filter((value): value is number => value !== null)
  const losingDurations = trades
    .filter((trade) => trade.pnl < 0)
    .map((trade) => {
      const bars = trade.exitBar - trade.entryBar
      return Number.isFinite(bars) && bars >= 0 ? bars : null
    })
    .filter((value): value is number => value !== null)

  const positionValues = trades
    .map((trade) => Math.abs(trade.entryPrice * trade.qty))
    .filter((value) => Number.isFinite(value))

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
