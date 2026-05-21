import type { BacktestResult, OhlcvBar } from '../../store/appStore'

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
const COMPACT_NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 2,
})

export type Trade = BacktestResult['trades'][number]

export type TradeTableRow = {
  key: string
  trade: Trade
  entryIndex: number | null
  exitIndex: number | null
  mfe: number | null
  mae: number | null
  sortTime: number
  cumulativePnl: number
}

export type TradeRowsBarIndexContext = Pick<BacktestResult, 'sourceBarIndexOffset' | 'barsContextLength'> | null

export const isClosedTrade = (trade: Trade) =>
  Number.isFinite(trade.exitBar) &&
  Number.isFinite(trade.exitPrice)

export const normalizeTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

export const formatTradeDateTime = (time?: number | null) => {
  const normalized = normalizeTimeMs(time)
  return normalized ? DATE_TIME_FORMATTER.format(new Date(normalized)) : '--'
}

export const formatCompactNumber = (value: number) => COMPACT_NUMBER_FORMATTER.format(value)

const buildTradeRowKey = (trade: Trade, index: number) =>
  [
    trade.id,
    trade.entryId,
    trade.exitId,
    trade.entryTime,
    trade.exitTime,
    trade.entryPrice,
    trade.exitPrice,
    trade.qty,
    index,
  ]
    .map((value) => (value === undefined || value === null || value === '' ? 'na' : String(value)))
    .join(':')

const findBarIndexByTime = (series: OhlcvBar[], time?: number | null) => {
  if (!series.length || !Number.isFinite(time)) return null
  const target = Number(time)
  if (target < series[0].time || target > series[series.length - 1].time) return null
  let lo = 0
  let hi = series.length - 1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = series[mid].time
    if (midTime === target) return mid
    if (midTime < target) lo = mid + 1
    else hi = mid - 1
  }
  return Math.max(0, Math.min(series.length - 1, hi))
}

const resolveTradeBarIndex = (
  bars: OhlcvBar[],
  time?: number | null,
  fallbackBar?: number | null,
  resultBarIndexContext?: TradeRowsBarIndexContext
) => {
  const timeIndex = findBarIndexByTime(bars, time)
  if (timeIndex !== null) return timeIndex
  if (!Number.isFinite(fallbackBar) || !bars.length) return null
  const sourceOffset = resultBarIndexContext?.sourceBarIndexOffset ?? 0
  const resultBarsContextLength = resultBarIndexContext?.barsContextLength ?? bars.length
  const prependShift = Math.max(0, bars.length - resultBarsContextLength)
  const index = Math.round(Number(fallbackBar) + sourceOffset + prependShift)
  if (index < 0 || index >= bars.length) return null
  return index
}

const resolveTradeExcursions = (
  bars: OhlcvBar[],
  trade: Trade,
  entryIndex: number | null,
  exitIndex: number | null
) => {
  const tradeStartIndex =
    entryIndex !== null && exitIndex !== null
      ? Math.min(entryIndex, exitIndex)
      : entryIndex ?? exitIndex
  const tradeEndIndex =
    entryIndex !== null && exitIndex !== null
      ? Math.max(entryIndex, exitIndex)
      : entryIndex ?? exitIndex
  let mfe = null as number | null
  let mae = null as number | null
  const qtyAbs = Math.abs(trade.qty || 0)
  if (Number.isFinite(trade.maxRunup) && trade.maxRunup > 0) {
    mfe = trade.maxRunup
  }
  if (Number.isFinite(trade.maxDrawdown) && trade.maxDrawdown > 0) {
    mae = trade.maxDrawdown
  }
  if (
    (mfe === null || mae === null) &&
    tradeStartIndex !== null &&
    tradeEndIndex !== null &&
    tradeStartIndex >= 0 &&
    tradeEndIndex < bars.length &&
    trade.entryPrice > 0
  ) {
    let maxHigh = -Infinity
    let minLow = Infinity
    for (let position = tradeStartIndex; position <= tradeEndIndex; position += 1) {
      const bar = bars[position]
      if (bar.high > maxHigh) maxHigh = bar.high
      if (bar.low < minLow) minLow = bar.low
    }
    const isLong = (trade.direction || 'Long').toLowerCase() !== 'short'
    if (mfe === null) {
      const favorablePriceDelta = isLong
        ? Math.max(0, maxHigh - trade.entryPrice)
        : Math.max(0, trade.entryPrice - minLow)
      mfe = favorablePriceDelta * qtyAbs
    }
    if (mae === null) {
      const adversePriceDelta = isLong
        ? Math.max(0, trade.entryPrice - minLow)
        : Math.max(0, maxHigh - trade.entryPrice)
      mae = adversePriceDelta * qtyAbs
    }
  }
  return { mfe, mae }
}

export const buildTradeRows = (
  bars: OhlcvBar[],
  trades: Trade[],
  resultBarIndexContext?: TradeRowsBarIndexContext
): TradeTableRow[] => {
  const items = trades.map((trade, index) => {
    const closed = isClosedTrade(trade)
    const entryTimeMs = normalizeTimeMs(trade.entryTime)
    const exitTimeMs = closed ? normalizeTimeMs(trade.exitTime) : null
    const entryIndex = resolveTradeBarIndex(bars, entryTimeMs, trade.entryBar, resultBarIndexContext)
    const exitIndex = closed ? resolveTradeBarIndex(bars, exitTimeMs, trade.exitBar, resultBarIndexContext) : null
    const sortIndex = exitIndex ?? entryIndex
    const sortTime = exitTimeMs ?? entryTimeMs ?? (sortIndex !== null ? bars[sortIndex]?.time : undefined) ?? 0
    const key = buildTradeRowKey(trade, index)
    const { mfe, mae } = resolveTradeExcursions(bars, trade, entryIndex, exitIndex)
    return {
      key,
      trade,
      entryIndex,
      exitIndex,
      mfe,
      mae,
      sortTime,
    }
  })

  const ascending = items.slice().sort((left, right) => left.sortTime - right.sortTime)
  let cumulative = 0
  const cumulativeByKey = new Map<string, number>()
  ascending.forEach((item) => {
    cumulative += item.trade.pnl || 0
    cumulativeByKey.set(item.key, cumulative)
  })

  return items
    .map((item) => ({
      ...item,
      cumulativePnl: cumulativeByKey.get(item.key) ?? 0,
    }))
    .sort((left, right) => right.sortTime - left.sortTime)
}

export const buildTradeRowMetrics = (item: TradeTableRow, baseCapital: number) => {
  const trade = item.trade
  const closed = isClosedTrade(trade)
  const isLong = (trade.direction || 'Long').toLowerCase() !== 'short'
  const positionValue =
    Number.isFinite(trade.qty) && Number.isFinite(trade.entryPrice)
      ? Math.abs(trade.qty * trade.entryPrice)
      : NaN
  const pnlPercent = positionValue > 0 ? (trade.pnl / positionValue) * 100 : NaN
  const cumulativePercent = baseCapital > 0 ? (item.cumulativePnl / baseCapital) * 100 : NaN
  const favorablePercent =
    Number.isFinite(trade.maxRunupPercent) && trade.maxRunupPercent > 0
      ? trade.maxRunupPercent
      : item.mfe !== null && positionValue > 0
        ? (item.mfe / positionValue) * 100
        : NaN
  const adversePercent =
    Number.isFinite(trade.maxDrawdownPercent) && trade.maxDrawdownPercent > 0
      ? -trade.maxDrawdownPercent
      : item.mae !== null && positionValue > 0
        ? -((item.mae / positionValue) * 100)
        : NaN
  const exitSignal = closed ? trade.exitComment || trade.exitId || 'Close entry(s) order' : 'Open trade'
  const entrySignal = trade.entryComment || trade.entryId || trade.direction || 'Long'

  return {
    closed,
    isLong,
    positionValue,
    pnlPercent,
    cumulativePercent,
    favorablePercent,
    adversePercent,
    exitSignal,
    entrySignal,
  }
}
