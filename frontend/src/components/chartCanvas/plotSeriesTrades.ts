import type { SeriesMarker, Time } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import { toTimestamp } from './helpers'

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

export const buildTradeMarkers = (
  bars: { time: number }[],
  trades: {
    entryBar: number
    exitBar: number
    entryTime?: number
    exitTime?: number
    entryPrice: number
    exitPrice: number
    qty?: number
  }[],
  barIndexOffset: number = 0,
  formatPrice?: (value: number) => string,
  options?: { includeQuantity?: boolean }
): SeriesMarker<Time>[] => {
  const markers: SeriesMarker<Time>[] = []
  const includeQuantity = Boolean(options?.includeQuantity)
  const format =
    formatPrice ??
    ((value: number) => {
      if (!Number.isFinite(value)) return String(value)
      const fixed = value.toFixed(8)
      return fixed.replace(/0+$/, '').replace(/\.$/, '')
    })

  for (const trade of trades) {
    const entryIndex = resolveTradeIndex(bars, trade.entryTime, trade.entryBar, barIndexOffset)
    if (entryIndex !== null) {
      const qtySuffix =
        includeQuantity && Number.isFinite(trade.qty) ? ` (${trade.qty})` : ''
      markers.push({
        time: toTimestamp(bars[entryIndex].time),
        position: 'belowBar',
        color: TV_THEME.up,
        shape: 'arrowUp',
        text: `BUY ${format(trade.entryPrice)}${qtySuffix}`,
      })
    }
    const exitIndex = resolveTradeIndex(bars, trade.exitTime, trade.exitBar, barIndexOffset)
    if (exitIndex !== null) {
      const qtySuffix =
        includeQuantity && Number.isFinite(trade.qty) ? ` (${trade.qty})` : ''
      markers.push({
        time: toTimestamp(bars[exitIndex].time),
        position: 'aboveBar',
        color: TV_THEME.down,
        shape: 'arrowDown',
        text: `SELL ${format(trade.exitPrice)}${qtySuffix}`,
      })
    }
  }

  return markers
}
