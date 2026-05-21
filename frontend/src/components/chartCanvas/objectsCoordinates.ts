import type { IChartApi, Logical, Time } from 'lightweight-charts'
import { isNaF64, isNaI64, resolveXloc, toTimestamp } from './helpers'
import { estimateLogicalIndexForTimeMs } from './objectTimeScale'
import type { PaneObjectsInput } from './objectsTypes'
import type { AnySeriesApi } from './seriesTypes'

export type PaneObjectCoordinateContext = {
  barIndexOffsetValue: number
  barSpacing: number
  barTimestamps: number[]
  leftX: number | null
  rightX: number | null
  timeIndex: Map<number, number>
  resolvePrice: (value: number) => number | null
  resolveTimeMsX: (timeMs: number, timestamp?: number) => number | null
  resolveX: (x: number, xloc?: string | null) => number | null
}

const toCoordinateNumber = (value: number | null) => (value === null ? null : Number(value))

export const createPaneObjectCoordinateContext = (
  chart: IChartApi,
  series: AnySeriesApi,
  input: PaneObjectsInput,
  timeIndex: Map<number, number>,
  barTimestamps: number[],
  timeTimestamps: Map<number, number>
): PaneObjectCoordinateContext => {
  const timeScale = chart.timeScale()
  const barSpacing = timeScale.options().barSpacing
  const visibleRange = timeScale.getVisibleLogicalRange()
  const timeCoordCache = new Map<number, number | null>()
  const logicalCoordCache = new Map<number, number | null>()
  const priceCoordCache = new Map<number, number | null>()
  const leftX = visibleRange
    ? toCoordinateNumber(timeScale.logicalToCoordinate(visibleRange.from))
    : null
  const rightX = visibleRange
    ? toCoordinateNumber(timeScale.logicalToCoordinate(visibleRange.to))
    : null
  const barIndexOffsetValue = Number.isFinite(input.barIndexOffset)
    ? (input.barIndexOffset as number)
    : 0

  const resolveTimeMsX = (timeMs: number, timestamp?: number) =>
    toCoordinateNumber(timeScale.timeToCoordinate((timestamp ?? toTimestamp(timeMs)) as Time)) ??
    (() => {
      const logical = estimateLogicalIndexForTimeMs(timeMs, barTimestamps)
      if (logical === null) return null
      return toCoordinateNumber(timeScale.logicalToCoordinate(logical as unknown as Logical))
    })()

  const resolveX = (x: number, xloc?: string | null) => {
    if (isNaI64(x)) return null
    const loc = resolveXloc(xloc)
    if (loc === 'bar_time') {
      if (timeCoordCache.has(x)) return timeCoordCache.get(x) ?? null
      let timestamp = timeTimestamps.get(x)
      if (timestamp === undefined) {
        timestamp = toTimestamp(x)
        timeTimestamps.set(x, timestamp)
      }
      const value = resolveTimeMsX(x, timestamp)
      timeCoordCache.set(x, value)
      return value
    }

    const logical = x + barIndexOffsetValue
    if (logicalCoordCache.has(logical)) return logicalCoordCache.get(logical) ?? null
    const value = toCoordinateNumber(timeScale.logicalToCoordinate(logical as unknown as Logical))
    logicalCoordCache.set(logical, value)
    return value
  }

  const resolvePrice = (value: number) => {
    if (isNaF64(value)) return null
    if (priceCoordCache.has(value)) return priceCoordCache.get(value) ?? null
    const resolved = toCoordinateNumber(series.priceToCoordinate(value))
    priceCoordCache.set(value, resolved)
    return resolved
  }

  return {
    barIndexOffsetValue,
    barSpacing,
    barTimestamps,
    leftX,
    rightX,
    timeIndex,
    resolvePrice,
    resolveTimeMsX,
    resolveX,
  }
}
