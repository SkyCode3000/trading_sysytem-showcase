import { resolveResultRelativeBarIndex } from '../../lib/chartFocus'
import {
  formatStrategyEntrySignal,
  formatStrategyExitSignal,
  formatStrategyTradeQuantity,
  normalizeStrategyTradeDirection,
  STRATEGY_TRADE_DEFAULT_EXIT_MARKER_TEXT,
} from '../../lib/strategyTradeFormat'
import { toTimestamp } from './helpers'
import type { PlotMarkerInput } from './markers'

export type TradeMarkerBarIndexContext = {
  sourceBarIndexOffset?: number
  barsContextLength?: number
} | null

export const STRATEGY_TRADE_ENTRY_MARKER_COLOR = '#2962FF'
export const STRATEGY_TRADE_EXIT_MARKER_COLOR = '#E040FB'
export const STRATEGY_TRADE_MARKER_TEXT_COLOR = '#B2B5BE'
export const STRATEGY_TRADE_MARKER_SIZE = 12
export const STRATEGY_TRADE_MARKER_STACK_GAP = 4
export const STRATEGY_TRADE_DEFAULT_EXIT_TEXT = STRATEGY_TRADE_DEFAULT_EXIT_MARKER_TEXT

export type TradeMarkerTrade = {
  entryBar: number
  exitBar?: number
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
  targetTime?: number | null,
  options?: { clampAfterLast?: boolean }
): number | null => {
  if (!targetTime || !Number.isFinite(targetTime) || bars.length === 0) return null
  let lo = 0
  let hi = bars.length - 1
  if (targetTime < bars[0].time) return null
  if (targetTime > bars[hi].time) return options?.clampAfterLast ? hi : null
  if (targetTime === bars[0].time) return 0
  if (targetTime === bars[hi].time) return hi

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
  barIndexOffset: number = 0,
  resultBarIndexContext: TradeMarkerBarIndexContext = null
): number | null => {
  const timeIndex = findBarIndexByTime(bars, time, { clampAfterLast: true })
  if (timeIndex !== null) return timeIndex
  if (fallback === undefined) return null
  if (!Number.isFinite(fallback)) return null
  const resultRelativeIndex = resolveResultRelativeBarIndex(
    bars,
    resultBarIndexContext,
    fallback
  )
  if (resultRelativeIndex !== null) return resultRelativeIndex
  const adjusted = Math.round(fallback + barIndexOffset)
  if (!Number.isFinite(adjusted)) return null
  if (adjusted < 0 || adjusted >= bars.length) return null
  return adjusted
}

const isShortTrade = (trade: TradeMarkerTrade): boolean =>
  normalizeStrategyTradeDirection(trade.direction) === 'short'

const entryMarkerText = (trade: TradeMarkerTrade): string =>
  formatStrategyEntrySignal(trade)

const exitMarkerText = (trade: TradeMarkerTrade): string =>
  formatStrategyExitSignal({ ...trade, marker: true })

const hasClosedTradeExit = (trade: TradeMarkerTrade): boolean =>
  Number.isFinite(trade.exitBar) && Number.isFinite(trade.exitPrice)

export const formatTradeQuantity = formatStrategyTradeQuantity

const withQuantity = (
  text: string,
  trade: TradeMarkerTrade,
  includeQuantity: boolean
): string => {
  if (!includeQuantity) return text
  const formattedQuantity = formatTradeQuantity(trade.qty)
  return formattedQuantity ? `${text}\n${formattedQuantity}` : text
}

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

export const stackedTradeMarkerOffsetPx = (
  shape: 'arrowUp' | 'arrowDown',
  stackIndex: number,
  markerSize: number = STRATEGY_TRADE_MARKER_SIZE
): number => {
  if (stackIndex <= 0) return 0
  const step = markerSize + STRATEGY_TRADE_MARKER_STACK_GAP
  return shape === 'arrowUp' ? stackIndex * step : -stackIndex * step
}

const nextStackOffset = (
  stackCounts: Map<string, number>,
  time: number,
  shape: 'arrowUp' | 'arrowDown'
): number => {
  const key = `${time}:${shape}`
  const stackIndex = stackCounts.get(key) ?? 0
  stackCounts.set(key, stackIndex + 1)
  return stackedTradeMarkerOffsetPx(shape, stackIndex)
}

type TradeMarkerEvent = {
  barIndex: number
  order: number
  time: PlotMarkerInput['time']
  value: number
  color: string
  shape: 'arrowUp' | 'arrowDown'
  text: string
}

export const buildTradeMarkers = (
  bars: Array<{ time: number; high?: number; low?: number; open?: number; close?: number }>,
  trades: TradeMarkerTrade[],
  barIndexOffset: number = 0,
  options?: {
    includeQuantity?: boolean
    resultBarIndexContext?: TradeMarkerBarIndexContext
  }
): PlotMarkerInput[] => {
  const markerEvents: TradeMarkerEvent[] = []
  const includeQuantity = Boolean(options?.includeQuantity)
  const resultBarIndexContext = options?.resultBarIndexContext ?? null
  const stackCounts = new Map<string, number>()
  let order = 0

  for (const trade of trades) {
    const shortTrade = isShortTrade(trade)
    const entryIndex = resolveTradeIndex(
      bars,
      trade.entryTime,
      trade.entryBar,
      barIndexOffset,
      resultBarIndexContext
    )
    if (entryIndex !== null) {
      const aboveBar = shortTrade
      const value = Number.isFinite(trade.entryPrice)
        ? trade.entryPrice!
        : fallbackTradeMarkerPrice(bars[entryIndex], aboveBar)
      if (value !== null) {
        const time = toTimestamp(bars[entryIndex].time)
        const shape = shortTrade ? 'arrowDown' : 'arrowUp'
        markerEvents.push({
          barIndex: entryIndex,
          order: order++,
          time,
          value,
          color: shortTrade
            ? STRATEGY_TRADE_EXIT_MARKER_COLOR
            : STRATEGY_TRADE_ENTRY_MARKER_COLOR,
          shape,
          text: withQuantity(entryMarkerText(trade), trade, includeQuantity),
        })
      }
    }
    const exitIndex = hasClosedTradeExit(trade)
      ? resolveTradeIndex(
          bars,
          trade.exitTime,
          trade.exitBar,
          barIndexOffset,
          resultBarIndexContext
        )
      : null
    if (exitIndex !== null) {
      const aboveBar = !shortTrade
      const value = Number.isFinite(trade.exitPrice)
        ? trade.exitPrice!
        : fallbackTradeMarkerPrice(bars[exitIndex], aboveBar)
      if (value !== null) {
        const time = toTimestamp(bars[exitIndex].time)
        const shape = shortTrade ? 'arrowUp' : 'arrowDown'
        markerEvents.push({
          barIndex: exitIndex,
          order: order++,
          time,
          value,
          color: shortTrade
            ? STRATEGY_TRADE_ENTRY_MARKER_COLOR
            : STRATEGY_TRADE_EXIT_MARKER_COLOR,
          shape,
          text: withQuantity(exitMarkerText(trade), trade, includeQuantity),
        })
      }
    }
  }

  return markerEvents
    .sort((a, b) => a.barIndex - b.barIndex || a.order - b.order)
    .map((event) => ({
      time: event.time,
      value: event.value,
      color: event.color,
      shape: event.shape,
      size: STRATEGY_TRADE_MARKER_SIZE,
      text: event.text,
      textColor: STRATEGY_TRADE_MARKER_TEXT_COLOR,
      verticalAnchor: 'price',
      verticalOffsetPx: nextStackOffset(stackCounts, Number(event.time), event.shape),
    }))
}
