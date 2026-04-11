import type { ChartViewRange, OhlcvBar } from '../../store/appStore'

export const buildFocusedTradeChartRange = (
  bars: OhlcvBar[],
  entryIndex: number | null,
  exitIndex: number | null,
): ChartViewRange | null => {
  if (!bars.length) return null
  const anchorIndex = entryIndex ?? exitIndex
  if (anchorIndex === null) return null
  const start = entryIndex !== null && exitIndex !== null ? Math.min(entryIndex, exitIndex) : anchorIndex
  const end = entryIndex !== null && exitIndex !== null ? Math.max(entryIndex, exitIndex) : anchorIndex
  const padding = Math.max(8, Math.round((end - start) * 0.2))
  const fromIndex = Math.max(0, start - padding)
  const toIndex = Math.min(bars.length - 1, end + padding)

  let minLow = Infinity
  let maxHigh = -Infinity
  for (let index = fromIndex; index <= toIndex; index += 1) {
    const bar = bars[index]
    if (bar.low < minLow) minLow = bar.low
    if (bar.high > maxHigh) maxHigh = bar.high
  }

  const pad = Number.isFinite(minLow) && Number.isFinite(maxHigh) ? (maxHigh - minLow) * 0.08 : 0
  return {
    from: bars[fromIndex].time,
    to: bars[toIndex].time,
    fromIndex,
    toIndex,
    priceRange:
      Number.isFinite(minLow) && Number.isFinite(maxHigh) && minLow !== maxHigh
        ? { min: minLow - pad, max: maxHigh + pad }
        : undefined,
  }
}
