import type { SeriesMarker, Time } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import { toTimestamp } from './helpers'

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
  firstNonEmpty(
    trade.exitComment,
    trade.exitId,
    'Exit'
  ) ?? 'Exit'

const withQuantity = (
  text: string,
  trade: TradeMarkerTrade,
  includeQuantity: boolean
): string =>
  includeQuantity && Number.isFinite(trade.qty) ? `${text} (${trade.qty})` : text

export const buildTradeMarkers = (
  bars: { time: number }[],
  trades: TradeMarkerTrade[],
  barIndexOffset: number = 0,
  options?: { includeQuantity?: boolean }
): SeriesMarker<Time>[] => {
  const markers: SeriesMarker<Time>[] = []
  const includeQuantity = Boolean(options?.includeQuantity)

  for (const trade of trades) {
    const shortTrade = isShortTrade(trade)
    const entryIndex = resolveTradeIndex(bars, trade.entryTime, trade.entryBar, barIndexOffset)
    if (entryIndex !== null) {
      markers.push({
        time: toTimestamp(bars[entryIndex].time),
        position: shortTrade ? 'aboveBar' : 'belowBar',
        color: shortTrade ? TV_THEME.down : TV_THEME.up,
        shape: shortTrade ? 'arrowDown' : 'arrowUp',
        text: withQuantity(entryMarkerText(trade), trade, includeQuantity),
      })
    }
    const exitIndex = resolveTradeIndex(bars, trade.exitTime, trade.exitBar, barIndexOffset)
    if (exitIndex !== null) {
      markers.push({
        time: toTimestamp(bars[exitIndex].time),
        position: shortTrade ? 'belowBar' : 'aboveBar',
        color: shortTrade ? TV_THEME.up : TV_THEME.down,
        shape: shortTrade ? 'arrowUp' : 'arrowDown',
        text: withQuantity(exitMarkerText(trade), trade, includeQuantity),
      })
    }
  }

  return markers
}
