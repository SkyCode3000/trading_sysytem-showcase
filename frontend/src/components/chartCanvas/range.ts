import type { OhlcvBar } from '../../store/appStore'

export type LogicalRange = { from: number; to: number }

export const isValidLogicalRange = (range: LogicalRange | null | undefined): range is LogicalRange =>
  Boolean(range && Number.isFinite(range.from) && Number.isFinite(range.to))

export const isNearRightEdge = (
  range: LogicalRange,
  lastIndex: number,
  thresholdBars = 1
): boolean => {
  if (!Number.isFinite(lastIndex) || lastIndex < 0) return true
  return range.to >= lastIndex - thresholdBars
}

export const getLatestBarTime = (bars: OhlcvBar[]) =>
  bars.length > 0 ? bars[bars.length - 1].time : null
