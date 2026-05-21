import type {
  BacktestResult,
  ChartViewRange,
  OhlcvBar,
  StrategyProperties,
} from '../store/appStore'
import { resolveResultRelativeBarIndex } from './chartFocus'
import { buildDistributionBuckets } from './strategyReport/distribution'
import { buildEpisodes } from './strategyReport/episodes'
import {
  DAY_MS,
  EPSILON,
  mean,
  normalizeTimeMs,
  safeRatio,
  standardDeviation,
  sum,
} from './strategyReport/math'
import { buildRange } from './strategyReport/range'
export { formatRangeLabel } from './strategyReport/range'
import {
  buildTradeBreakdown,
  estimateCommission,
  normalizeDirection,
} from './strategyReport/trades'
import type { ReportRangeKey, StrategyReportModel } from './strategyReport/types'
export type {
  BenchmarkTriplet,
  Direction,
  DistributionBucket,
  ReportRange,
  ReportRangeKey,
  StrategyReportModel,
  Trade,
  TradeBreakdown,
} from './strategyReport/types'

const isClosedTrade = (trade: BacktestResult['trades'][number]) =>
  Number.isFinite(trade.exitBar) &&
  Number.isFinite(trade.exitPrice)

const hasFinitePnl = (trade: BacktestResult['trades'][number]) => Number.isFinite(trade.pnl)

const barTimeAtIndex = (
  bars: OhlcvBar[],
  index?: number | null,
  result?: Pick<BacktestResult, 'sourceBarIndexOffset' | 'barsContextLength'> | null
): number | null => {
  const roundedIndex = resolveResultRelativeBarIndex(bars, result ?? null, index)
  if (roundedIndex === null) return null
  return normalizeTimeMs(bars[roundedIndex].time) ?? bars[roundedIndex].time
}

export const buildStrategyReportModel = ({
  bars,
  chartViewRange,
  customRange,
  currency,
  rangeKey,
  result,
  strategyProperties,
}: {
  bars: OhlcvBar[]
  chartViewRange: ChartViewRange | null
  customRange?: { from: number; to: number } | null
  currency: string
  rangeKey: ReportRangeKey
  result: BacktestResult | null
  strategyProperties: StrategyProperties | null
}): StrategyReportModel => {
  const baseCapitalDefault = strategyProperties?.initialCapital ?? 0
  const range = buildRange(rangeKey, bars, chartViewRange, customRange)
  const filteredBars =
    range && bars.length > 0 ? bars.slice(range.fromIndex, range.toIndex + 1) : bars
  const filteredBarTimes = filteredBars.map((bar) => normalizeTimeMs(bar.time) ?? bar.time)
  const alignedEquityCurve = result?.equityCurve?.length
    ? result.equityCurve.slice(0, Math.min(result.equityCurve.length, bars.length))
    : []
  const filteredEquityCurve =
    range && alignedEquityCurve.length > 0
      ? alignedEquityCurve.slice(range.fromIndex, Math.min(range.toIndex + 1, alignedEquityCurve.length))
      : alignedEquityCurve
  const chartPointCount =
    filteredEquityCurve.length > 0
      ? Math.min(filteredBarTimes.length, filteredEquityCurve.length)
      : filteredBarTimes.length
  const chartBars =
    chartPointCount > 0 ? filteredBars.slice(0, chartPointCount) : filteredBars
  const chartTimes =
    chartPointCount > 0 ? filteredBarTimes.slice(0, chartPointCount) : filteredBarTimes

  const trades = result?.trades ?? []
  const filteredTrades = trades.filter((trade) => {
    if (!range) return true
    const entryTime = normalizeTimeMs(trade.entryTime) ?? barTimeAtIndex(bars, trade.entryBar, result) ?? range.from
    const exitTime = isClosedTrade(trade)
      ? normalizeTimeMs(trade.exitTime) ?? barTimeAtIndex(bars, trade.exitBar, result) ?? entryTime
      : range.to
    return entryTime <= range.to && exitTime >= range.from
  })
  const closedTrades = filteredTrades.filter(isClosedTrade)
  const closedTradesWithPnl = closedTrades.filter(hasFinitePnl)
  const openTrades = filteredTrades.filter((trade) => !isClosedTrade(trade))

  const baseCapital =
    rangeKey === 'all'
      ? baseCapitalDefault
      : filteredEquityCurve[0] ?? baseCapitalDefault
  const currentEquity =
    filteredEquityCurve.length > 0 ? filteredEquityCurve[filteredEquityCurve.length - 1] : null
  const netProfit =
    filteredEquityCurve.length > 1
      ? filteredEquityCurve[filteredEquityCurve.length - 1] - filteredEquityCurve[0]
      : rangeKey === 'all'
        ? result?.metrics?.netProfit ?? 0
        : 0
  const netProfitPercent =
    baseCapital > EPSILON ? (netProfit / baseCapital) * 100 : result?.metrics?.netProfitPercent ?? 0
  const grossProfit = sum(closedTradesWithPnl.filter((trade) => trade.pnl > 0).map((trade) => trade.pnl))
  const grossLossAbs = Math.abs(
    sum(closedTradesWithPnl.filter((trade) => trade.pnl < 0).map((trade) => trade.pnl))
  )
  const totalTrades = closedTrades.length
  const winningTrades = closedTradesWithPnl.filter((trade) => trade.pnl > 0).length
  const losingTrades = closedTradesWithPnl.filter((trade) => trade.pnl < 0).length
  const winRate = safeRatio(winningTrades * 100, totalTrades)
  const profitFactor = safeRatio(grossProfit, grossLossAbs)

  let maxDrawdown = 0
  let maxDrawdownPercent = 0
  let runningPeak = filteredEquityCurve[0] ?? baseCapital
  const equityPercent: number[] = []
  const drawdownPercent: number[] = []
  const pnlDeltaPercent: number[] = []

  filteredEquityCurve.forEach((value, index) => {
    if (value > runningPeak) runningPeak = value
    const drawdown = Math.max(0, runningPeak - value)
    maxDrawdown = Math.max(maxDrawdown, drawdown)
    const drawdownPct = runningPeak > EPSILON ? -((runningPeak - value) / runningPeak) * 100 : 0
    maxDrawdownPercent = Math.min(maxDrawdownPercent, drawdownPct)
    equityPercent.push(baseCapital > EPSILON ? ((value - baseCapital) / baseCapital) * 100 : 0)
    drawdownPercent.push(drawdownPct)
    if (index === 0 || baseCapital <= EPSILON) {
      pnlDeltaPercent.push(0)
    } else {
      pnlDeltaPercent.push(((value - filteredEquityCurve[index - 1]) / baseCapital) * 100)
    }
  })

  const buyHoldPercent = filteredBars.length >= 2 && filteredBars[0].close > EPSILON
    ? ((filteredBars[filteredBars.length - 1].close - filteredBars[0].close) / filteredBars[0].close) * 100
    : 0
  const buyHoldReturn = (baseCapital * buyHoldPercent) / 100
  const outperformance = netProfit - buyHoldReturn

  const estimatedCommission = estimateCommission(closedTrades, strategyProperties)
  const closedTradePnl = sum(closedTradesWithPnl.map((trade) => trade.pnl))
  const openPnl = netProfit - closedTradePnl
  const openTradeDirection = openTrades.length
    ? normalizeDirection(openTrades[openTrades.length - 1].direction)
    : null
  const openTradesCount = openTrades.length
  const openLongTrades = openTrades.filter((trade) => normalizeDirection(trade.direction) === 'long')
  const openShortTrades = openTrades.filter((trade) => normalizeDirection(trade.direction) === 'short')
  const openLongTradesCount = openLongTrades.length
  const openShortTradesCount = openShortTrades.length
  const openTradePnlSum = sum(openTrades.map((trade) => trade.pnl).filter((value) => Number.isFinite(value)))
  const hasDirectionalOpenPnl = Math.abs(openTradePnlSum) > EPSILON
  const openLongPnl = hasDirectionalOpenPnl
    ? sum(openLongTrades.map((trade) => trade.pnl).filter((value) => Number.isFinite(value)))
    : openTradeDirection === 'long' && Math.abs(openPnl) > EPSILON
      ? openPnl
      : null
  const openShortPnl = hasDirectionalOpenPnl
    ? sum(openShortTrades.map((trade) => trade.pnl).filter((value) => Number.isFinite(value)))
    : openTradeDirection === 'short' && Math.abs(openPnl) > EPSILON
      ? openPnl
      : null

  const buyHoldSeries = chartBars.map((bar) => {
    if (chartBars.length < 2 || chartBars[0].close <= EPSILON) return 0
    return ((bar.close - chartBars[0].close) / chartBars[0].close) * 100
  })

  const buyHoldMax =
    chartBars.length > 0 && chartBars[0].close > EPSILON
      ? Math.max(...chartBars.map((bar) => ((bar.high - chartBars[0].close) / chartBars[0].close) * 100))
      : null
  const buyHoldMin =
    chartBars.length > 0 && chartBars[0].close > EPSILON
      ? Math.min(...chartBars.map((bar) => ((bar.low - chartBars[0].close) / chartBars[0].close) * 100))
      : null
  const strategyMax = equityPercent.length ? Math.max(...equityPercent) : null
  const strategyMin = equityPercent.length ? Math.min(...equityPercent) : null

  const tradeReturnPercents = closedTradesWithPnl
    .map((trade) => {
      const notional = Math.abs(trade.entryPrice * trade.qty)
      if (!Number.isFinite(notional) || notional <= EPSILON) return null
      return (trade.pnl / notional) * 100
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))
  const profitPercents = tradeReturnPercents.filter((value) => value > 0)
  const lossPercents = tradeReturnPercents.filter((value) => value < 0).map((value) => Math.abs(value))

  const breakdownAll = buildTradeBreakdown(closedTrades)
  const breakdownLong = buildTradeBreakdown(
    closedTrades.filter((trade) => normalizeDirection(trade.direction) === 'long')
  )
  const breakdownShort = buildTradeBreakdown(
    closedTrades.filter((trade) => normalizeDirection(trade.direction) === 'short')
  )

  const { runUps, drawdowns } = buildEpisodes(filteredEquityCurve, chartTimes)
  const averageRunUpValue = mean(runUps.map((episode) => episode.value))
  const averageRunUpDuration = mean(runUps.map((episode) => episode.durationMs))
  const maxRunUpValue = runUps.length ? Math.max(...runUps.map((episode) => episode.value)) : null
  const averageDrawdownValue = mean(drawdowns.map((episode) => episode.value))
  const averageDrawdownDuration = mean(drawdowns.map((episode) => episode.durationMs))

  const intervals = filteredBars
    .slice(1)
    .map((bar, index) => (normalizeTimeMs(bar.time) ?? bar.time) - (normalizeTimeMs(filteredBars[index].time) ?? filteredBars[index].time))
    .filter((value) => value > 0)
  const typicalIntervalMs = intervals.length ? mean(intervals) ?? DAY_MS : DAY_MS
  const periodsPerYear = typicalIntervalMs > EPSILON ? (365.25 * DAY_MS) / typicalIntervalMs : 0
  const returns = filteredEquityCurve
    .slice(1)
    .map((value, index) => {
      const previous = filteredEquityCurve[index]
      if (previous <= EPSILON) return null
      return (value - previous) / previous
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))
  const avgReturn = mean(returns)
  const returnStdDev = standardDeviation(returns)
  const downsideStdDev = standardDeviation(returns.filter((value) => value < 0))
  const computedSharpeRatio =
    avgReturn !== null && returnStdDev !== null && returnStdDev > EPSILON && periodsPerYear > 0
      ? (avgReturn / returnStdDev) * Math.sqrt(periodsPerYear)
      : null
  const sharpeRatio =
    result?.metrics && Number.isFinite(result.metrics.sharpeRatio)
      ? result.metrics.sharpeRatio
      : computedSharpeRatio
  const sortinoRatio =
    avgReturn !== null && downsideStdDev !== null && downsideStdDev > EPSILON && periodsPerYear > 0
      ? (avgReturn / downsideStdDev) * Math.sqrt(periodsPerYear)
      : null

  const firstTime = chartTimes[0] ?? range?.from ?? 0
  const lastTime = chartTimes[chartTimes.length - 1] ?? range?.to ?? firstTime
  const durationDays = Math.max(1 / 24, (lastTime - firstTime) / DAY_MS)
  const cagrPercent =
    baseCapital > EPSILON && currentEquity !== null && currentEquity > EPSILON
      ? (Math.pow(currentEquity / baseCapital, 365.25 / durationDays) - 1) * 100
      : null
  const accountSizeRequired = Math.max(maxDrawdown, baseCapitalDefault > 0 ? baseCapitalDefault * 0 : 0)
  const avgMarginUsed =
    strategyProperties && strategyProperties.marginLong > 0
      ? (breakdownAll.avgPositionValue ?? 0) * (strategyProperties.marginLong / 100)
      : 0
  const maxMarginUsed =
    strategyProperties && strategyProperties.marginLong > 0
      ? (breakdownAll.maxPositionValue ?? 0) * (strategyProperties.marginLong / 100)
      : 0

  return {
    hasData: Boolean(result && filteredBars.length > 0),
    range,
    baseCapital,
    currentEquity,
    currency,
    filteredTrades,
    filteredBars,
    summary: {
      netProfit,
      netProfitPercent,
      grossProfit,
      grossLossAbs,
      totalTrades,
      winningTrades,
      losingTrades,
      winRate,
      profitFactor,
      maxDrawdown,
      maxDrawdownPercent: Math.abs(maxDrawdownPercent),
      openPnl,
      estimatedCommission,
      buyHoldReturn,
      buyHoldPercent,
      outperformance,
      openTradesCount,
      openTradeDirection,
      openLongTradesCount,
      openShortTradesCount,
      openLongPnl,
      openShortPnl,
    },
    chart: {
      times: chartTimes,
      equityPercent,
      buyHoldPercent: buyHoldSeries,
      drawdownPercent,
      pnlDeltaPercent,
    },
    benchmark: {
      buyHold: {
        max: buyHoldMax,
        current: buyHoldPercent,
        min: buyHoldMin,
      },
      strategy: {
        max: strategyMax,
        current: netProfitPercent,
        min: strategyMin,
      },
    },
    tradeDistribution: {
      buckets: buildDistributionBuckets(tradeReturnPercents),
      averageLossPercent: mean(lossPercents),
      averageProfitPercent: mean(profitPercents),
      winCount: winningTrades,
      lossCount: losingTrades,
      breakevenCount: Math.max(0, totalTrades - winningTrades - losingTrades),
    },
    tradeBreakdown: {
      all: breakdownAll,
      long: breakdownLong,
      short: breakdownShort,
    },
    capitalEfficiency: {
      cagrPercent,
      accountSizeRequired,
      returnOnAccountSizePercent:
        accountSizeRequired > EPSILON ? (netProfit / accountSizeRequired) * 100 : null,
      netProfitVsLargestLossPercent:
        breakdownAll.largestLosingTrade && breakdownAll.largestLosingTrade > EPSILON
          ? (netProfit / breakdownAll.largestLosingTrade) * 100
          : null,
      avgMarginUsed,
      maxMarginUsed,
      marginEfficiency: avgMarginUsed > EPSILON ? netProfit / avgMarginUsed : null,
      marginCalls: 0,
    },
    riskAdjusted: {
      sharpeRatio,
      sortinoRatio,
    },
    runUps: {
      averageDurationMs: averageRunUpDuration,
      averageValue: averageRunUpValue,
      maxValue: maxRunUpValue,
      maxPercent:
        maxRunUpValue !== null && baseCapital > EPSILON ? (maxRunUpValue / baseCapital) * 100 : null,
    },
    drawdowns: {
      averageDurationMs: averageDrawdownDuration,
      averageValue: averageDrawdownValue,
      maxValue: maxDrawdown,
      maxPercent: Math.abs(maxDrawdownPercent),
      returnOfMaxDrawdown: maxDrawdown > EPSILON ? netProfit / maxDrawdown : null,
    },
  }
}
