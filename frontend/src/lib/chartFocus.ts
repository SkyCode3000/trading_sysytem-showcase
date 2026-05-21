import type { ChartViewRange, OhlcvBar } from '../store/appStore'
import type { BacktestResult } from '../store/appStore.types'
import type { StrategyXRayHighlight } from './strategyXRay'

type ResultBarIndexContext = Pick<BacktestResult, 'sourceBarIndexOffset' | 'barsContextLength'> | null
type ChartFocusBar = Pick<OhlcvBar, 'time' | 'high' | 'low'>

export const normalizeChartTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

export const findChartBarIndexByTime = (bars: Array<Pick<OhlcvBar, 'time'>>, time?: number | null) => {
  const target = normalizeChartTimeMs(time)
  if (!target || bars.length === 0) return null
  if (target < bars[0].time || target > bars[bars.length - 1].time) return null
  let lo = 0
  let hi = bars.length - 1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = bars[mid].time
    if (midTime === target) return mid
    if (midTime < target) lo = mid + 1
    else hi = mid - 1
  }
  return Math.max(0, Math.min(bars.length - 1, hi))
}

export const resolveResultRelativeBarIndex = (
  bars: readonly unknown[],
  result: ResultBarIndexContext,
  barIndex?: number | null,
) => {
  if (!Number.isFinite(barIndex) || bars.length === 0) return null
  const sourceOffset = result?.sourceBarIndexOffset ?? 0
  const resultBarsContextLength = result?.barsContextLength ?? bars.length
  const prependShift = Math.max(0, bars.length - resultBarsContextLength)
  const resolved = Math.round((barIndex ?? 0) + sourceOffset + prependShift)
  if (resolved < 0 || resolved >= bars.length) return null
  return resolved
}

export const resolveStrategyXRayHighlightIndex = (
  bars: Array<Pick<OhlcvBar, 'time'>>,
  result: ResultBarIndexContext,
  highlight: StrategyXRayHighlight,
) => {
  const timeIndex = findChartBarIndexByTime(bars, highlight.time)
  if (timeIndex !== null) return timeIndex
  const absoluteIndex = Number.isFinite(highlight.absoluteBarIndex) ? Math.round(highlight.absoluteBarIndex!) : null
  if (absoluteIndex !== null && absoluteIndex >= 0 && absoluteIndex < bars.length) return absoluteIndex
  return resolveResultRelativeBarIndex(bars, result, highlight.barIndex)
}

const resolvePriceRange = (bars: ChartFocusBar[], fromIndex: number, toIndex: number) => {
  let minLow = Infinity
  let maxHigh = -Infinity
  for (let index = fromIndex; index <= toIndex; index += 1) {
    const bar = bars[index]
    if (bar.low < minLow) minLow = bar.low
    if (bar.high > maxHigh) maxHigh = bar.high
  }
  if (!Number.isFinite(minLow) || !Number.isFinite(maxHigh) || minLow === maxHigh) return undefined
  const pad = (maxHigh - minLow) * 0.1
  return { min: minLow - pad, max: maxHigh + pad }
}

export const buildCenteredChartRange = (
  bars: ChartFocusBar[],
  centerIndex: number,
  visibleBars = 56,
): ChartViewRange | null => {
  if (!bars.length || !Number.isFinite(centerIndex)) return null
  const safeCenter = Math.max(0, Math.min(bars.length - 1, Math.round(centerIndex)))
  const halfWindow = Math.max(8, Math.round(visibleBars / 2))
  const fromIndex = Math.max(0, safeCenter - halfWindow)
  const toIndex = Math.min(bars.length - 1, safeCenter + halfWindow)
  return {
    from: bars[fromIndex].time,
    to: bars[toIndex].time,
    fromIndex,
    toIndex,
    priceRange: resolvePriceRange(bars, fromIndex, toIndex),
  }
}

export const buildFocusedTradeChartRange = (
  bars: ChartFocusBar[],
  entryIndex: number | null,
  exitIndex: number | null,
): ChartViewRange | null => {
  if (!bars.length) return null
  const anchorIndex = entryIndex ?? exitIndex
  if (anchorIndex === null) return null

  if (entryIndex === null || exitIndex === null) {
    return buildCenteredChartRange(bars, anchorIndex, 44)
  }

  const start = Math.min(entryIndex, exitIndex)
  const end = Math.max(entryIndex, exitIndex)
  const center = Math.round((start + end) / 2)
  const visibleBars = Math.max(44, (end - start) + Math.max(18, Math.round((end - start) * 0.6)))
  return buildCenteredChartRange(bars, center, visibleBars)
}

export const buildStrategyXRayHighlightChartRange = (
  bars: ChartFocusBar[],
  result: ResultBarIndexContext,
  highlight: StrategyXRayHighlight,
): ChartViewRange | null => {
  const index = resolveStrategyXRayHighlightIndex(bars, result, highlight)
  if (index !== null) return buildCenteredChartRange(bars, index, 56)
  if (bars.length > 0) return buildCenteredChartRange(bars, bars.length - 1, 80)
  return null
}
