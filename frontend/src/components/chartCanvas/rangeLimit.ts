import type { LogicalRange } from './range'

export const MAX_BARS_IN_VIEW = 2000

export const clampVisibleRange = (
  range: LogicalRange,
  lastIndex: number,
  maxBars: number,
  keepRightEdge: boolean,
  minRightIndex: number
): LogicalRange | null => {
  const span = range.to - range.from
  if (!Number.isFinite(span) || span <= maxBars) return null
  let from: number
  let to: number
  if (keepRightEdge) {
    to = range.to
    from = to - maxBars
  } else {
    const center = (range.from + range.to) / 2
    from = center - maxBars / 2
    to = center + maxBars / 2
  }
  if (from < 0) {
    to += -from
    from = 0
  }
  const effectiveRightIndex = Number.isFinite(minRightIndex)
    ? Math.max(lastIndex, minRightIndex)
    : lastIndex
  if (Number.isFinite(effectiveRightIndex) && effectiveRightIndex >= 0 && keepRightEdge && to < effectiveRightIndex) {
    const shift = effectiveRightIndex - to
    to += shift
    from += shift
  }
  return { from, to }
}
