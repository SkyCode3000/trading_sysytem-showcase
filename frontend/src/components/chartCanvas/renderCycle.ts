import type {
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  Time,
} from 'lightweight-charts'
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

export type ChartRenderRefs = {
  seriesRef: MutableRefObject<ISeriesApi<any, any, any>[]>
  markersRef: MutableRefObject<ISeriesMarkersPluginApi<Time> | null>
  primitivesRef: MutableRefObject<
    Array<{ series: ISeriesApi<any, any, any>; primitive: ChartPrimitive }>
  >
  structureRef: MutableRefObject<ChartStructure | null>
  structureKeyRef: MutableRefObject<string | null>
  priceLinesRef: MutableRefObject<Array<{ series: ISeriesApi<any, any, any>; line: PriceLineHandle }>>
  persistedRangeRef: MutableRefObject<LogicalRange | null>
  needsRangeRestoreRef: MutableRefObject<boolean>
  pendingRangeRef: MutableRefObject<{ from: number; to: number; shift: number } | null>
  autoScrollRef: MutableRefObject<boolean>
  lastBarTimeRef: MutableRefObject<number | null>
  shouldFitRef: MutableRefObject<boolean>
  readyNotifiedRef: MutableRefObject<boolean>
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
  refs: ChartRenderRefs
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
  refs,
}: RenderCycleInput) => {
  const {
    seriesRef,
    markersRef,
    primitivesRef,
    structureRef,
    structureKeyRef,
    priceLinesRef,
    persistedRangeRef,
    needsRangeRestoreRef,
    pendingRangeRef,
    autoScrollRef,
    lastBarTimeRef,
    shouldFitRef,
    readyNotifiedRef,
  } = refs

  const latestBarTime = getLatestBarTime(bars)
  const prevBarTime = lastBarTimeRef.current
  const newBarAdded = latestBarTime !== null && prevBarTime !== null && latestBarTime > prevBarTime

  const clearChart = () => {
    primitivesRef.current.forEach(({ series, primitive }) => {
      series.detachPrimitive(primitive)
    })
    primitivesRef.current = []

    if (markersRef.current) {
      markersRef.current.detach()
      markersRef.current = null
    }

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
    if (!viewRange) {
      const currentRange = chart.timeScale().getVisibleLogicalRange()
      if (currentRange && Number.isFinite(currentRange.from) && Number.isFinite(currentRange.to)) {
        persistedRangeRef.current = { from: currentRange.from, to: currentRange.to }
      }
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
  }

  const structure = structureRef.current
  if (!structure) return

  primitivesRef.current.forEach(({ series, primitive }) => {
    series.detachPrimitive(primitive)
  })
  primitivesRef.current = []
  if (markersRef.current) {
    markersRef.current.detach()
    markersRef.current = null
  }
  priceLinesRef.current.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  priceLinesRef.current = []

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

  if (hasMainRange) {
    const mainScale = chart.priceScale('right', 0)
    mainScale.applyOptions({ autoScale: false })
    mainScale.setVisibleRange({
      from: priceRanges!.main!.min,
      to: priceRanges!.main!.max,
    })
  }
  if (hasIndicatorRange && structure.indicatorPaneIndex !== 0) {
    const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
    indicatorScale.applyOptions({ autoScale: false })
    indicatorScale.setVisibleRange({
      from: priceRanges!.indicator!.min,
      to: priceRanges!.indicator!.max,
    })
  }

  if (hasViewRange) {
    if (hasLogicalRange) {
      applyRangeUpdate(() => {
        chart.timeScale().setVisibleLogicalRange({
          from: (viewRangeFromIndex ?? 0) - normalizedLeftOffset,
          to: (viewRangeToIndex ?? 0) + normalizedRightOffset,
        })
      })
    } else {
      const fromIndex = findBarIndexByTime(bars, viewRange?.from)
      const toIndex = findBarIndexByTime(bars, viewRange?.to)
      if (useLogicalRange && fromIndex !== null && toIndex !== null) {
        applyRangeUpdate(() => {
          chart.timeScale().setVisibleLogicalRange({
            from: fromIndex - normalizedLeftOffset,
            to: toIndex + normalizedRightOffset,
          })
        })
      } else if (viewRange) {
        applyRangeUpdate(() => {
          chart.timeScale().setVisibleRange({
            from: toTimestamp(viewRange.from),
            to: toTimestamp(viewRange.to),
          })
        })
      }
    }
    shouldFitRef.current = false
  } else if (needsRangeRestoreRef.current && persistedRangeRef.current && !pendingRangeRef.current) {
    applyRangeUpdate(() => {
      chart.timeScale().setVisibleLogicalRange(persistedRangeRef.current!)
    })
    needsRangeRestoreRef.current = false
    shouldFitRef.current = false
  } else if (persistedRangeRef.current && !pendingRangeRef.current && !autoScrollRef.current) {
    applyRangeUpdate(() => {
      chart.timeScale().setVisibleLogicalRange(persistedRangeRef.current!)
    })
    shouldFitRef.current = false
  } else if (shouldFitRef.current && !pendingRangeRef.current) {
    applyRangeUpdate(() => {
      chart.timeScale().fitContent()
    })
    shouldFitRef.current = false
  } else if (!pendingRangeRef.current && autoScrollRef.current && newBarAdded) {
    const timeScale = chart.timeScale()
    if (typeof timeScale.scrollToRealTime === 'function') {
      applyRangeUpdate(() => {
        timeScale.scrollToRealTime()
      })
    }
  }

  const visibleRange = chart.timeScale().getVisibleLogicalRange()
  if (isValidLogicalRange(visibleRange)) {
    autoScrollRef.current = isNearRightEdge(visibleRange, bars.length - 1)
  }
  lastBarTimeRef.current = latestBarTime
  if (hasData && !readyNotifiedRef.current) {
    readyNotifiedRef.current = true
    onReady?.()
  }

}
