import { TV_THEME } from '../../chart/theme'
import { toTimestamp } from './helpers'
import type { PlotMarkerInput } from './markers'

export type TradeMarkerTrade = {
  entryBar: number
  exitBar: number
  entryTime?: number | null
  exitTime?: number | null
  entryPrice?: number
  exitPrice?: number
  qty?: number | null
  direction?: string | null
  entryId?: string | null
  exitId?: string | null
  entryComment?: string | null
  exitComment?: string | null
}

export const findBarIndexByTime = (
  bars: { time: number }[],
  targetTime?: number | null
): number | null => {
  if (!targetTime || !Number.isFinite(targetTime) || bars.length === 0) return null
  let lo = 0
  let hi = bars.length - 1
  if (targetTime <= bars[0].time) return 0
  if (targetTime >= bars[hi].time) return hi

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = bars[mid].time
    if (midTime === targetTime) return mid
    if (midTime < targetTime) {
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  if (hi < 0) return 0
  if (hi >= bars.length) return bars.length - 1
  return hi
}

const resolveTradeIndex = (
  bars: { time: number }[],
  time?: number | null,
  fallback?: number,
  barIndexOffset: number = 0
): number | null => {
  if (Number.isFinite(time) && bars.length > 0) {
    const firstTime = bars[0].time
    const lastTime = bars[bars.length - 1].time
    if (time! < firstTime || time! > lastTime) {
      return null
    }
  }
  const timeIndex = findBarIndexByTime(bars, time)
  if (timeIndex !== null) return timeIndex
  if (fallback === undefined) return null
  const adjusted = Math.round(fallback + barIndexOffset)
  if (adjusted < 0 || adjusted >= bars.length) return null
  return adjusted
}

const isShortTrade = (trade: TradeMarkerTrade): boolean =>
  (trade.direction ?? '').toLowerCase().includes('short')

const firstNonEmpty = (...values: Array<string | null | undefined>): string | null => {
  for (const value of values) {
    const trimmed = value?.trim()
    if (trimmed) return trimmed
  }
  return null
}

const entryMarkerText = (trade: TradeMarkerTrade): string => {
  const defaultText = isShortTrade(trade) ? 'Short' : 'Long'
  return firstNonEmpty(trade.entryComment, trade.entryId, defaultText) ?? defaultText
}

const exitMarkerText = (trade: TradeMarkerTrade): string =>
  firstNonEmpty(trade.exitComment, trade.exitId, 'Exit') ?? 'Exit'

const withQuantity = (
  text: string,
  trade: TradeMarkerTrade,
  includeQuantity: boolean
): string =>
  includeQuantity && Number.isFinite(trade.qty) ? `${text} (${trade.qty})` : text

const fallbackTradeMarkerPrice = (
  bar: { high?: number; low?: number; open?: number; close?: number },
  aboveBar: boolean
): number | null => {
  const directional = aboveBar ? bar.high : bar.low
  if (Number.isFinite(directional)) return directional!
  if (Number.isFinite(bar.close)) return bar.close!
  if (Number.isFinite(bar.open)) return bar.open!
  return null
}

export const buildTradeMarkers = (
  bars: Array<{ time: number; high?: number; low?: number; open?: number; close?: number }>,
  trades: TradeMarkerTrade[],
  barIndexOffset: number = 0,
  options?: { includeQuantity?: boolean }
): PlotMarkerInput[] => {
  const markers: PlotMarkerInput[] = []
  const includeQuantity = Boolean(options?.includeQuantity)

  for (const trade of trades) {
    const shortTrade = isShortTrade(trade)
    const entryIndex = resolveTradeIndex(bars, trade.entryTime, trade.entryBar, barIndexOffset)
    if (entryIndex !== null) {
      const aboveBar = shortTrade
      const value = Number.isFinite(trade.entryPrice)
        ? trade.entryPrice!
        : fallbackTradeMarkerPrice(bars[entryIndex], aboveBar)
      if (value !== null) {
        markers.push({
          time: toTimestamp(bars[entryIndex].time),
          value,
          color: shortTrade ? TV_THEME.down : TV_THEME.up,
          shape: shortTrade ? 'arrowDown' : 'arrowUp',
          size: 14,
          text: withQuantity(entryMarkerText(trade), trade, includeQuantity),
          verticalAnchor: 'price',
        })
      }
    }
    const exitIndex = resolveTradeIndex(bars, trade.exitTime, trade.exitBar, barIndexOffset)
    if (exitIndex !== null) {
      const aboveBar = !shortTrade
      const value = Number.isFinite(trade.exitPrice)
        ? trade.exitPrice!
        : fallbackTradeMarkerPrice(bars[exitIndex], aboveBar)
      if (value !== null) {
        markers.push({
          time: toTimestamp(bars[exitIndex].time),
          value,
          color: shortTrade ? TV_THEME.up : TV_THEME.down,
          shape: shortTrade ? 'arrowUp' : 'arrowDown',
          size: 14,
          text: withQuantity(exitMarkerText(trade), trade, includeQuantity),
          verticalAnchor: 'price',
        })
      }
    }
  }

  return markers
}
