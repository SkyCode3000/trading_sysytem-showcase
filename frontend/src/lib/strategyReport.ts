import type {
  BacktestResult,
  ChartViewRange,
  OhlcvBar,
  StrategyProperties,
} from '../store/appStore'

export type ReportRangeKey = 'chart' | '7d' | '30d' | '90d' | '365d' | 'all' | 'custom'

type Trade = BacktestResult['trades'][number]
type Direction = 'long' | 'short'

export type ReportRange = {
  key: ReportRangeKey
  label: string
  from: number
  to: number
  fromIndex: number
  toIndex: number
}

export type BenchmarkTriplet = {
  max: number | null
  current: number | null
  min: number | null
}

export type DistributionBucket = {
  from: number
  to: number
  label: string
  lossCount: number
  profitCount: number
}

export type TradeBreakdown = {
  totalTrades: number
  winningTrades: number
  losingTrades: number
  grossProfit: number
  grossLossAbs: number
  netProfit: number
  winRate: number | null
  profitFactor: number | null
  avgPnl: number | null
  avgWinningTrade: number | null
  avgLosingTrade: number | null
  avgWinLossRatio: number | null
  largestWinningTrade: number | null
  largestWinningTradePercent: number | null
  largestWinnerShareOfGrossProfit: number | null
  largestLosingTrade: number | null
  largestLosingTradePercent: number | null
  largestLoserShareOfGrossLoss: number | null
  avgBarsInTrades: number | null
  avgBarsInWinningTrades: number | null
  avgBarsInLosingTrades: number | null
  avgPositionValue: number | null
  maxPositionValue: number | null
}

export type StrategyReportModel = {
  hasData: boolean
  range: ReportRange | null
  baseCapital: number
  currentEquity: number | null
  currency: string
  filteredTrades: Trade[]
  filteredBars: OhlcvBar[]
  summary: {
    netProfit: number
    netProfitPercent: number
    grossProfit: number
    grossLossAbs: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    winRate: number | null
    profitFactor: number | null
    maxDrawdown: number
    maxDrawdownPercent: number
    openPnl: number
    estimatedCommission: number
    buyHoldReturn: number
    buyHoldPercent: number
    outperformance: number
    openTradesCount: number
    openTradeDirection: Direction | null
  }
  chart: {
    times: number[]
    equityPercent: number[]
    buyHoldPercent: number[]
    drawdownPercent: number[]
    pnlDeltaPercent: number[]
  }
  benchmark: {
    buyHold: BenchmarkTriplet
    strategy: BenchmarkTriplet
  }
  tradeDistribution: {
    buckets: DistributionBucket[]
    averageLossPercent: number | null
    averageProfitPercent: number | null
    winCount: number
    lossCount: number
    breakevenCount: number
  }
  tradeBreakdown: {
    all: TradeBreakdown
    long: TradeBreakdown
    short: TradeBreakdown
  }
  capitalEfficiency: {
    cagrPercent: number | null
    accountSizeRequired: number
    returnOnAccountSizePercent: number | null
    netProfitVsLargestLossPercent: number | null
    avgMarginUsed: number | null
    maxMarginUsed: number | null
    marginEfficiency: number | null
    marginCalls: number
  }
  riskAdjusted: {
    sharpeRatio: number | null
    sortinoRatio: number | null
  }
  runUps: {
    averageDurationMs: number | null
    averageValue: number | null
    maxValue: number | null
    maxPercent: number | null
  }
  drawdowns: {
    averageDurationMs: number | null
    averageValue: number | null
    maxValue: number
    maxPercent: number
    returnOfMaxDrawdown: number | null
  }
}

const DAY_MS = 24 * 60 * 60 * 1000
const EPSILON = 1e-9

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

const mean = (values: number[]) => (values.length ? sum(values) / values.length : null)

const standardDeviation = (values: number[]) => {
  if (values.length < 2) return null
  const avg = mean(values)
  if (avg === null) return null
  const variance = values.reduce((total, value) => total + (value - avg) ** 2, 0) / values.length
  return variance > 0 ? Math.sqrt(variance) : 0
}

const normalizeTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

const normalizeDirection = (value?: string | null): Direction =>
  value?.toLowerCase() === 'short' ? 'short' : 'long'

const safeRatio = (numerator: number, denominator: number) =>
  Math.abs(denominator) <= EPSILON ? null : numerator / denominator

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

const findFirstIndexAtOrAfter = (times: number[], target: number) => {
  let lo = 0
  let hi = times.length - 1
  let answer = times.length - 1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (times[mid] >= target) {
      answer = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }
  return answer
}

const findLastIndexAtOrBefore = (times: number[], target: number) => {
  let lo = 0
  let hi = times.length - 1
  let answer = 0
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (times[mid] <= target) {
      answer = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return answer
}

const buildRange = (
  key: ReportRangeKey,
  bars: OhlcvBar[],
  chartViewRange: ChartViewRange | null,
  customRange?: { from: number; to: number } | null
): ReportRange | null => {
  if (bars.length === 0) return null
  const normalizedBarTimes = bars.map((bar) => normalizeTimeMs(bar.time) ?? bar.time)
  const first = normalizedBarTimes[0]
  const last = normalizedBarTimes[normalizedBarTimes.length - 1]
  let from = first
  let to = last

  if (key === 'chart' && chartViewRange) {
    from = clamp(normalizeTimeMs(chartViewRange.from) ?? first, first, last)
    to = clamp(normalizeTimeMs(chartViewRange.to) ?? last, first, last)
  } else if (key === '7d') {
    from = Math.max(first, last - 7 * DAY_MS)
  } else if (key === '30d') {
    from = Math.max(first, last - 30 * DAY_MS)
  } else if (key === '90d') {
    from = Math.max(first, last - 90 * DAY_MS)
  } else if (key === '365d') {
    from = Math.max(first, last - 365 * DAY_MS)
  } else if (key === 'custom' && customRange) {
    from = clamp(customRange.from, first, last)
    to = clamp(customRange.to, first, last)
  }

  if (from > to) {
    const swap = from
    from = to
    to = swap
  }

  const fromIndex = findFirstIndexAtOrAfter(normalizedBarTimes, from)
  const toIndex = findLastIndexAtOrBefore(normalizedBarTimes, to)
  return {
    key,
    label:
      key === 'chart'
        ? 'Range from chart'
        : key === '7d'
          ? 'Last 7 days'
        : key === '30d'
          ? 'Last 30 days'
        : key === '90d'
          ? 'Last 90 days'
          : key === '365d'
              ? 'Last 365 days'
              : key === 'custom'
                ? 'Custom date range'
              : 'Entire history',
    from: normalizedBarTimes[fromIndex] ?? first,
    to: normalizedBarTimes[toIndex] ?? last,
    fromIndex,
    toIndex,
  }
}

const estimateCommission = (trades: Trade[], properties: StrategyProperties | null) => {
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

type Episode = {
  value: number
  durationMs: number
}

const buildEpisodes = (values: number[], times: number[]) => {
  const runUps: Episode[] = []
  const drawdowns: Episode[] = []
  if (values.length < 2 || times.length !== values.length) {
    return { runUps, drawdowns }
  }

  let sign = 0
  let startIndex = 0
  let accumulated = 0

  const pushEpisode = (episodeSign: number, endIndex: number) => {
    if (!episodeSign || Math.abs(accumulated) <= EPSILON) return
    const durationMs = Math.max(0, times[endIndex] - times[startIndex])
    const episode = { value: Math.abs(accumulated), durationMs }
    if (episodeSign > 0) {
      runUps.push(episode)
    } else {
      drawdowns.push(episode)
    }
  }

  for (let index = 1; index < values.length; index += 1) {
    const delta = values[index] - values[index - 1]
    const nextSign = delta > EPSILON ? 1 : delta < -EPSILON ? -1 : 0
    if (nextSign === 0) continue
    if (sign === 0) {
      sign = nextSign
      startIndex = index - 1
      accumulated = delta
      continue
    }
    if (nextSign === sign) {
      accumulated += delta
      continue
    }
    pushEpisode(sign, index - 1)
    sign = nextSign
    startIndex = index - 1
    accumulated = delta
  }

  pushEpisode(sign, values.length - 1)
  return { runUps, drawdowns }
}

const buildDistributionBuckets = (values: number[]) => {
  if (values.length === 0) return [] as DistributionBucket[]
  const maxAbs = Math.max(5, ...values.map((value) => Math.abs(value)))
  const bucketCount = 10
  const start = -maxAbs
  const step = (maxAbs * 2) / bucketCount
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const from = start + index * step
    const to = from + step
    return {
      from,
      to,
      label: `${from.toFixed(0)}%`,
      lossCount: 0,
      profitCount: 0,
    }
  })

  values.forEach((value) => {
    const bucketIndex = clamp(Math.floor((value - start) / step), 0, bucketCount - 1)
    if (value >= 0) {
      buckets[bucketIndex].profitCount += 1
    } else {
      buckets[bucketIndex].lossCount += 1
    }
  })

  return buckets
}

const buildTradeBreakdown = (trades: Trade[]) => {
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
    null
  )
  const largestLosingTrade = losingTrades.reduce<number | null>(
    (best, trade) => (best === null || trade.pnl < best ? trade.pnl : best),
    null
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

export const formatRangeLabel = (range: ReportRange | null, locale = 'en-US') => {
  if (!range) return '--'
  const formatter = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${formatter.format(new Date(range.from))} - ${formatter.format(new Date(range.to))}`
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
    const entryTime = normalizeTimeMs(trade.entryTime) ?? range.from
    const exitTime = normalizeTimeMs(trade.exitTime) ?? entryTime
    return entryTime <= range.to && exitTime >= range.from
  })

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
  const grossProfit = sum(filteredTrades.filter((trade) => trade.pnl > 0).map((trade) => trade.pnl))
  const grossLossAbs = Math.abs(
    sum(filteredTrades.filter((trade) => trade.pnl < 0).map((trade) => trade.pnl))
  )
  const totalTrades = filteredTrades.length
  const winningTrades = filteredTrades.filter((trade) => trade.pnl > 0).length
  const losingTrades = filteredTrades.filter((trade) => trade.pnl < 0).length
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

  const estimatedCommission = estimateCommission(filteredTrades, strategyProperties)
  const closedTradePnl = sum(filteredTrades.map((trade) => trade.pnl))
  const openPnl = netProfit - closedTradePnl
  const openTradeDirection = filteredTrades.length
    ? normalizeDirection(filteredTrades[filteredTrades.length - 1].direction)
    : null
  const openTradesCount = Math.abs(openPnl) > EPSILON ? 1 : 0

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

  const tradeReturnPercents = filteredTrades
    .map((trade) => {
      const notional = Math.abs(trade.entryPrice * trade.qty)
      if (notional <= EPSILON) return null
      return (trade.pnl / notional) * 100
    })
    .filter((value): value is number => value !== null && Number.isFinite(value))
  const profitPercents = tradeReturnPercents.filter((value) => value > 0)
  const lossPercents = tradeReturnPercents.filter((value) => value < 0).map((value) => Math.abs(value))

  const breakdownAll = buildTradeBreakdown(filteredTrades)
  const breakdownLong = buildTradeBreakdown(
    filteredTrades.filter((trade) => normalizeDirection(trade.direction) === 'long')
  )
  const breakdownShort = buildTradeBreakdown(
    filteredTrades.filter((trade) => normalizeDirection(trade.direction) === 'short')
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
