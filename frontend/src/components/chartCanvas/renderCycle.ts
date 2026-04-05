import type { IChartApi, ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import type { MutableRefObject } from 'react'
import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar, PlotStyle, StyleSettings } from '../../store/appStore'
import type { PaneProportions } from './panes'
import type { SafeResult } from './safeResult'
import type { SeriesPriceFormat } from './priceFormat'
import { buildChartStructure, type ChartStructure } from './structure'
import { renderChartData, type ChartPrimitive, type PriceLineHandle } from './render'
import { findBarIndexByTime } from './plotSeries'
import { toTimestamp } from './helpers'
import {
  getLatestBarTime,
  isNearRightEdge,
  isValidLogicalRange,
  type LogicalRange,
} from './range'
import type { ChartPriceRanges, ChartViewRange } from './types'
import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'

export type ChartRenderRefs = {
  seriesRef: MutableRefObject<AnySeriesApi[]>
  markersRef: MutableRefObject<ISeriesMarkersPluginApi<Time> | null>
  primitivesRef: MutableRefObject<Array<{ series: AnySeriesApi; primitive: ChartPrimitive }>>
  structureRef: MutableRefObject<ChartStructure | null>
  structureKeyRef: MutableRefObject<string | null>
  priceLinesRef: MutableRefObject<Array<{ series: AnySeriesApi; line: PriceLineHandle }>>
  persistedRangeRef: MutableRefObject<LogicalRange | null>
  persistedPriceRangesRef: MutableRefObject<ChartPriceRanges | null>
  persistedIndicatorPaneIndexRef: MutableRefObject<number | null>
  needsRangeRestoreRef: MutableRefObject<boolean>
  needsPriceRangeRestoreRef: MutableRefObject<boolean>
  skipRangePersistRef: MutableRefObject<boolean>
  pendingRangeRef: MutableRefObject<{ from?: number; to?: number; shift: number } | null>
  autoScrollRef: MutableRefObject<boolean>
  lastBarTimeRef: MutableRefObject<number | null>
  shouldFitRef: MutableRefObject<boolean>
  readyNotifiedRef: MutableRefObject<boolean>
  rangeHoldUntilRef: MutableRefObject<number>
}

type RenderCycleInput = {
  chart: IChartApi
  hasData: boolean
  bars: OhlcvBar[]
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showVolume: boolean
  paneProportions?: PaneProportions
  effectiveBarSpacing: number
  mainPriceFormat: SeriesPriceFormat | null
  structureKey: string
  plotStyles?: Record<string, PlotStyle> | null
  styleSettings?: StyleSettings | null
  indicatorVisible?: boolean
  viewRange?: ChartViewRange
  priceRanges?: ChartPriceRanges
  barIndexOffset?: number
  hideLabels: boolean
  gridLineTimes?: number[]
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
  normalizedIndicatorScaleMargins?: { top: number; bottom: number } | null
  useCustomVertGrid: boolean
  formatPrice: (value: number) => string
  onReady?: () => void
  applyRangeUpdate: (action: () => void) => void
  hasLogicalRange: boolean
  useLogicalRange: boolean
  viewRangeFromIndex?: number
  viewRangeToIndex?: number
  normalizedLeftOffset: number
  normalizedRightOffset: number
  futureRightReserve: number
  refs: ChartRenderRefs
}

type PriceScaleRange = { min: number; max: number }
const DEFAULT_INITIAL_VISIBLE_BARS = 240
const PENDING_RANGE_HOLD_MS = 400

const ensureMinRightLogicalRange = (
  range: LogicalRange,
  minRightIndex: number
): LogicalRange => {
  if (!Number.isFinite(minRightIndex) || range.to >= minRightIndex) return range
  const shift = minRightIndex - range.to
  return {
    from: range.from + shift,
    to: range.to + shift,
  }
}

const buildRightAnchoredLogicalRange = (
  barsLength: number,
  minRightIndex: number
): LogicalRange => {
  const to = Math.max(barsLength - 1, minRightIndex) + 2
  const from = Math.max(0, to - DEFAULT_INITIAL_VISIBLE_BARS)
  return { from, to }
}

const restorePendingLogicalRange = ({
  chart,
  pendingRangeRef,
  persistedRangeRef,
  shouldFitRef,
  autoScrollRef,
  rangeHoldUntilRef,
  minRightIndex,
  applyRangeUpdate,
}: {
  chart: IChartApi
  pendingRangeRef: MutableRefObject<{ from?: number; to?: number; shift: number } | null>
  persistedRangeRef: MutableRefObject<LogicalRange | null>
  shouldFitRef: MutableRefObject<boolean>
  autoScrollRef: MutableRefObject<boolean>
  rangeHoldUntilRef: MutableRefObject<number>
  minRightIndex: number
  applyRangeUpdate: (action: () => void) => void
}): boolean => {
  if (!pendingRangeRef.current) return false

  const pending = pendingRangeRef.current
  pendingRangeRef.current = null

  const currentRange = chart.timeScale().getVisibleLogicalRange()
  const hasPendingRange = Number.isFinite(pending.from) && Number.isFinite(pending.to)
  const hasCurrentRange = isValidLogicalRange(currentRange)
  const shift = Number.isFinite(pending.shift) ? pending.shift : 0
  const epsilon = 0.01
  const pendingRange = hasPendingRange
    ? { from: pending.from as number, to: pending.to as number }
    : null
  const currentSafeRange = hasCurrentRange
    ? { from: currentRange!.from, to: currentRange!.to }
    : null

  if (pendingRange && currentSafeRange) {
    const alreadyShifted =
      Math.abs(currentSafeRange.from - (pendingRange.from + shift)) <= epsilon &&
      Math.abs(currentSafeRange.to - (pendingRange.to + shift)) <= epsilon
    if (alreadyShifted) {
      persistedRangeRef.current = currentSafeRange
      shouldFitRef.current = false
      autoScrollRef.current = false
      rangeHoldUntilRef.current = Date.now() + PENDING_RANGE_HOLD_MS
      return true
    }
  }

  const baseRange = currentSafeRange ?? pendingRange
  if (!baseRange) {
    return false
  }

  const nextRange = ensureMinRightLogicalRange(
    shift
      ? {
          from: baseRange.from + shift,
          to: baseRange.to + shift,
        }
      : baseRange,
    minRightIndex
  )
  persistedRangeRef.current = nextRange
  shouldFitRef.current = false
  autoScrollRef.current = false
  rangeHoldUntilRef.current = Date.now() + PENDING_RANGE_HOLD_MS
  applyRangeUpdate(() => {
    chart.timeScale().setVisibleLogicalRange(nextRange)
  })
  return true
}

const getVisiblePriceRange = (scale: unknown): PriceScaleRange | null => {
  const range = (scale as { getVisibleRange?: () => { from: number; to: number } | null })
    .getVisibleRange?.()
  if (!range) return null
  if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return null
  if (range.from === range.to) return null
  return { min: Math.min(range.from, range.to), max: Math.max(range.from, range.to) }
}

export const renderChartCycle = ({
  chart,
  hasData,
  bars,
  safeResult,
  scriptMetadata,
  showVolume,
  paneProportions,
  effectiveBarSpacing,
  mainPriceFormat,
  structureKey,
  plotStyles,
  styleSettings,
  indicatorVisible,
  viewRange,
  priceRanges,
  barIndexOffset,
  hideLabels,
  gridLineTimes,
  priceTicks,
  indicatorPriceTicks,
  normalizedIndicatorScaleMargins,
  useCustomVertGrid,
  formatPrice,
  onReady,
  applyRangeUpdate,
  hasLogicalRange,
  useLogicalRange,
  viewRangeFromIndex,
  viewRangeToIndex,
  normalizedLeftOffset,
  normalizedRightOffset,
  futureRightReserve,
  refs,
}: RenderCycleInput) => {
  const cycleStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const {
    seriesRef,
    markersRef,
    primitivesRef,
    structureRef,
    structureKeyRef,
    priceLinesRef,
    persistedRangeRef,
    persistedPriceRangesRef,
    persistedIndicatorPaneIndexRef,
    needsRangeRestoreRef,
    needsPriceRangeRestoreRef,
    skipRangePersistRef,
    pendingRangeRef,
    autoScrollRef,
    lastBarTimeRef,
    shouldFitRef,
    readyNotifiedRef,
    rangeHoldUntilRef,
  } = refs

  const latestBarTime = getLatestBarTime(bars)
  const prevBarTime = lastBarTimeRef.current
  const newBarAdded = latestBarTime !== null && prevBarTime !== null && latestBarTime > prevBarTime
  const rangeHoldActive = rangeHoldUntilRef.current > Date.now()
  const minRightIndex = bars.length - 1 + futureRightReserve

  const clearChart = () => {
    const currentStructure = structureRef.current
    if (currentStructure) {
      if (currentStructure.mainTimeGridPrimitive) {
        currentStructure.candleSeries.detachPrimitive(currentStructure.mainTimeGridPrimitive)
        currentStructure.mainTimeGridPrimitive = null
      }
      if (currentStructure.mainPriceGridPrimitive) {
        currentStructure.candleSeries.detachPrimitive(currentStructure.mainPriceGridPrimitive)
        currentStructure.mainPriceGridPrimitive = null
      }
      if (currentStructure.indicatorSeries && currentStructure.indicatorTimeGridPrimitive) {
        currentStructure.indicatorSeries.detachPrimitive(currentStructure.indicatorTimeGridPrimitive)
        currentStructure.indicatorTimeGridPrimitive = null
      }
      if (currentStructure.indicatorSeries && currentStructure.indicatorPriceGridPrimitive) {
        currentStructure.indicatorSeries.detachPrimitive(currentStructure.indicatorPriceGridPrimitive)
        currentStructure.indicatorPriceGridPrimitive = null
      }
      if (currentStructure.volumeSeries && currentStructure.volumeTimeGridPrimitive) {
        currentStructure.volumeSeries.detachPrimitive(currentStructure.volumeTimeGridPrimitive)
        currentStructure.volumeTimeGridPrimitive = null
      }
      currentStructure.timeGridSource = null
      currentStructure.mainPriceTicksSource = null
      currentStructure.indicatorPriceTicksSource = null
      currentStructure.hlinePriceLines.forEach(({ series, line }) => {
        series.removePriceLine(line)
      })
      currentStructure.hlinePriceLines = []
      currentStructure.hlineSource = null
      currentStructure.plotMarkerPrimitives.forEach((primitive, plotId) => {
        const state = currentStructure.plotSeries.get(plotId)
        if (!state) return
        if (state.kind === 'line') {
          state.series.detachPrimitive(primitive)
        }
      })
      currentStructure.plotMarkerPrimitives.clear()
      currentStructure.plotSeriesDataRefs.clear()
      if (currentStructure.tradeMarkersPrimitive) {
        currentStructure.tradeMarkersPrimitive.detach()
        currentStructure.tradeMarkersPrimitive = null
      }
      currentStructure.tradeMarkersSource = null
      currentStructure.tradeMarkersVisible = false
      currentStructure.tradeMarkersShowQuantity = false
    }

    primitivesRef.current.forEach(({ series, primitive }) => {
      series.detachPrimitive(primitive)
    })
    primitivesRef.current = []

    markersRef.current = null

    priceLinesRef.current.forEach(({ series, line }) => {
      series.removePriceLine(line)
    })
    priceLinesRef.current = []

    seriesRef.current.forEach((series) => chart.removeSeries(series))
    seriesRef.current = []

    const panes = chart.panes()
    for (let i = panes.length - 1; i >= 1; i -= 1) {
      chart.removePane(i)
    }
  }

  if (!hasData) {
    clearChart()
    structureRef.current = null
    structureKeyRef.current = null
    return
  }

  if (structureKeyRef.current !== structureKey) {
    const rebuildStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    if (!viewRange && !skipRangePersistRef.current) {
      const currentRange = chart.timeScale().getVisibleLogicalRange()
      if (currentRange && Number.isFinite(currentRange.from) && Number.isFinite(currentRange.to)) {
        persistedRangeRef.current = { from: currentRange.from, to: currentRange.to }
      }
    } else if (skipRangePersistRef.current) {
      persistedRangeRef.current = null
    }
    const currentStructure = structureRef.current
    const mainRange = getVisiblePriceRange(chart.priceScale('right', 0))
    const indicatorPaneIndex =
      currentStructure && currentStructure.indicatorPaneIndex !== 0
        ? currentStructure.indicatorPaneIndex
        : null
    const indicatorRange =
      indicatorPaneIndex !== null
        ? getVisiblePriceRange(chart.priceScale('right', indicatorPaneIndex))
        : null

    if (!skipRangePersistRef.current) {
      if (mainRange || indicatorRange) {
        persistedPriceRangesRef.current = {
          ...(mainRange ? { main: { min: mainRange.min, max: mainRange.max } } : {}),
          ...(indicatorRange
            ? { indicator: { min: indicatorRange.min, max: indicatorRange.max } }
            : {}),
        }
        persistedIndicatorPaneIndexRef.current = indicatorPaneIndex
        needsPriceRangeRestoreRef.current = true
      }
    } else {
      persistedPriceRangesRef.current = null
      needsPriceRangeRestoreRef.current = false
    }

    clearChart()

    const { structure, series } = buildChartStructure({
      chart,
      safeResult,
      scriptMetadata,
      showVolume,
      paneProportions,
      effectiveBarSpacing,
      mainPriceFormat,
      plotStyles,
    })

    structureRef.current = structure
    seriesRef.current = series
    structureKeyRef.current = structureKey
    needsRangeRestoreRef.current = true
    if (rebuildStart > 0) {
      recordChartPerf('structure_rebuild_ms', performance.now() - rebuildStart)
    }
  }

  const structure = structureRef.current
  if (!structure) return

  primitivesRef.current.forEach(({ series, primitive }) => {
    series.detachPrimitive(primitive)
  })
  primitivesRef.current = []
  priceLinesRef.current.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  priceLinesRef.current = []

  const renderStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const renderResult = renderChartData({
    chart,
    structure,
    bars,
    safeResult,
    scriptMetadata,
    barIndexOffset,
    hideLabels,
    gridLineTimes,
    priceTicks,
    indicatorPriceTicks,
    indicatorScaleMargins: normalizedIndicatorScaleMargins ?? null,
    mainPriceFormat,
    effectiveBarSpacing,
    useCustomVertGrid,
    formatPrice,
    plotStyles,
    styleSettings,
    indicatorVisible,
  })

  primitivesRef.current = renderResult.attachments.primitives
  priceLinesRef.current = renderResult.attachments.priceLines
  markersRef.current = renderResult.attachments.markers
  if (renderResult.attachments.createdSeries.length > 0) {
    seriesRef.current.push(...renderResult.attachments.createdSeries)
  }

  const hasViewRange = viewRange && Number.isFinite(viewRange.from) && Number.isFinite(viewRange.to)
  const hasMainRange =
    priceRanges?.main &&
    Number.isFinite(priceRanges.main.min) &&
    Number.isFinite(priceRanges.main.max) &&
    priceRanges.main.min !== priceRanges.main.max
  const hasIndicatorRange =
    priceRanges?.indicator &&
    Number.isFinite(priceRanges.indicator.min) &&
    Number.isFinite(priceRanges.indicator.max) &&
    priceRanges.indicator.min !== priceRanges.indicator.max

  let appliedExplicitRange = false
  if (hasMainRange) {
    const mainScale = chart.priceScale('right', 0)
    mainScale.applyOptions({ autoScale: false })
    mainScale.setVisibleRange({
      from: priceRanges!.main!.min,
      to: priceRanges!.main!.max,
    })
    appliedExplicitRange = true
  }
  if (hasIndicatorRange && structure.indicatorPaneIndex !== 0) {
    const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
    indicatorScale.applyOptions({ autoScale: false })
    indicatorScale.setVisibleRange({
      from: priceRanges!.indicator!.min,
      to: priceRanges!.indicator!.max,
    })
    appliedExplicitRange = true
  }
  if (appliedExplicitRange) {
    needsPriceRangeRestoreRef.current = false
  }
  if (!appliedExplicitRange && needsPriceRangeRestoreRef.current && persistedPriceRangesRef.current) {
    const persistedRanges = persistedPriceRangesRef.current
    if (persistedRanges.main) {
      const mainScale = chart.priceScale('right', 0)
      mainScale.applyOptions({ autoScale: false })
      mainScale.setVisibleRange({
        from: persistedRanges.main.min,
        to: persistedRanges.main.max,
      })
    }
    if (
      persistedRanges.indicator &&
      structure.indicatorPaneIndex !== 0 &&
      persistedIndicatorPaneIndexRef.current === structure.indicatorPaneIndex
    ) {
      const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: false })
      indicatorScale.setVisibleRange({
        from: persistedRanges.indicator.min,
        to: persistedRanges.indicator.max,
      })
    }
    needsPriceRangeRestoreRef.current = false
  }

  const pendingRangeApplied = !hasViewRange
    ? restorePendingLogicalRange({
        chart,
        pendingRangeRef,
        persistedRangeRef,
        shouldFitRef,
        autoScrollRef,
        rangeHoldUntilRef,
        minRightIndex,
        applyRangeUpdate,
      })
    : false

  if (hasViewRange) {
    if (viewRange?.priceRange) {
      const mainScale = chart.priceScale('right', 0)
      const min = viewRange.priceRange.min
      const max = viewRange.priceRange.max
      if (Number.isFinite(min) && Number.isFinite(max) && min !== max) {
        mainScale.applyOptions({ autoScale: false })
        mainScale.setVisibleRange({ from: min, to: max })
        persistedPriceRangesRef.current = { main: { min, max } }
        needsPriceRangeRestoreRef.current = false
      }
    } else if (viewRange?.autoScale) {
      const mainScale = chart.priceScale('right', 0)
      mainScale.applyOptions({ autoScale: true })
      if (structure.indicatorPaneIndex !== 0) {
        const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
        indicatorScale.applyOptions({ autoScale: true })
      }
      persistedPriceRangesRef.current = null
      needsPriceRangeRestoreRef.current = false
    }
    let appliedLogicalRange: LogicalRange | null = null
    if (hasLogicalRange) {
      appliedLogicalRange = ensureMinRightLogicalRange({
        from: (viewRangeFromIndex ?? 0) - normalizedLeftOffset,
        to: (viewRangeToIndex ?? 0) + normalizedRightOffset,
      }, minRightIndex)
      applyRangeUpdate(() => {
        chart.timeScale().setVisibleLogicalRange(appliedLogicalRange!)
      })
    } else {
      const fromIndex = findBarIndexByTime(bars, viewRange?.from)
      const toIndex = findBarIndexByTime(bars, viewRange?.to)
      if (useLogicalRange && fromIndex !== null && toIndex !== null) {
        appliedLogicalRange = ensureMinRightLogicalRange({
          from: fromIndex - normalizedLeftOffset,
          to: toIndex + normalizedRightOffset,
        }, minRightIndex)
        applyRangeUpdate(() => {
          chart.timeScale().setVisibleLogicalRange(appliedLogicalRange!)
        })
      } else if (viewRange) {
        applyRangeUpdate(() => {
          chart.timeScale().setVisibleRange({
            from: toTimestamp(viewRange.from),
            to: toTimestamp(viewRange.to),
          })
          const nextRange = chart.timeScale().getVisibleLogicalRange()
          if (isValidLogicalRange(nextRange)) {
            appliedLogicalRange = ensureMinRightLogicalRange(
              { from: nextRange.from, to: nextRange.to },
              minRightIndex
            )
            chart.timeScale().setVisibleLogicalRange(appliedLogicalRange)
          }
        })
      }
    }
    shouldFitRef.current = false
    if (appliedLogicalRange) {
      persistedRangeRef.current = appliedLogicalRange
      autoScrollRef.current = false
      rangeHoldUntilRef.current = Date.now() + 1500
    }
  } else if (pendingRangeApplied) {
    needsRangeRestoreRef.current = false
  } else if (needsRangeRestoreRef.current && persistedRangeRef.current && !pendingRangeRef.current) {
    applyRangeUpdate(() => {
      chart.timeScale().setVisibleLogicalRange(
        ensureMinRightLogicalRange(persistedRangeRef.current!, minRightIndex)
      )
    })
    needsRangeRestoreRef.current = false
    shouldFitRef.current = false
  } else if (shouldFitRef.current && !pendingRangeRef.current) {
    const initialRange = buildRightAnchoredLogicalRange(bars.length, minRightIndex)
    applyRangeUpdate(() => {
      chart.timeScale().setVisibleLogicalRange(initialRange)
    })
    const mainScale = chart.priceScale('right', 0)
    mainScale.applyOptions({ autoScale: true })
    if (structure.indicatorPaneIndex !== 0) {
      const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: true })
    }
    persistedPriceRangesRef.current = null
    needsPriceRangeRestoreRef.current = false
    persistedRangeRef.current = initialRange
    autoScrollRef.current = true
    shouldFitRef.current = false
  } else if (!pendingRangeRef.current && autoScrollRef.current && newBarAdded && !rangeHoldActive) {
    const timeScale = chart.timeScale()
    if (typeof timeScale.scrollToRealTime === 'function') {
      applyRangeUpdate(() => {
        timeScale.scrollToRealTime()
      })
    }
  }

  const visibleRange = chart.timeScale().getVisibleLogicalRange()
  if (isValidLogicalRange(visibleRange) && !rangeHoldActive) {
    autoScrollRef.current = isNearRightEdge(visibleRange, minRightIndex)
  }
  lastBarTimeRef.current = latestBarTime
  if (hasData && !readyNotifiedRef.current) {
    readyNotifiedRef.current = true
    onReady?.()
  }
  if (skipRangePersistRef.current && hasData) {
    skipRangePersistRef.current = false
  }
  if (renderStart > 0) {
    recordChartPerf('render_data_ms', performance.now() - renderStart)
  }
  if (cycleStart > 0) {
    recordChartPerf('render_cycle_ms', performance.now() - cycleStart)
  }

}
