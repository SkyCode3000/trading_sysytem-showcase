import type { ISeriesApi, ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import { useEffect, useMemo, useRef } from 'react'
import { useThemeStore } from '../store/themeStore'
import type { BacktestResult, OhlcvBar } from '../store/appStore'
import type { ScriptMetadata, Syminfo } from '../lib/api'
import { normalizeOffsetToBars, normalizeScaleMargins, toTimestamp } from './chartCanvas/helpers'
import { findBarIndexByTime } from './chartCanvas/plotSeries'
import { buildSafeResult } from './chartCanvas/safeResult'
import { formatPriceValue, mergeSyminfo, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { type PaneProportions } from './chartCanvas/panes'
import { buildStructureKey } from './chartCanvas/structureKey'
import { buildChartOptions } from './chartCanvas/chartOptions'
import { useChartInstance } from './chartCanvas/useChartInstance'
import { buildChartStructure, type ChartStructure } from './chartCanvas/structure'
import {
  renderChartData,
  type ChartPrimitive,
  type PriceLineHandle,
} from './chartCanvas/render'

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

type ChartViewRange = {
  from: number
  to: number
  barSpacing?: number
  rightOffset?: number
  leftOffset?: number
  fromIndex?: number
  toIndex?: number
}

type ChartPriceRanges = {
  main?: { min: number; max: number }
  indicator?: { min: number; max: number }
}

type LogicalRange = { from: number; to: number }

type ChartCanvasProps = {
  bars: OhlcvBar[]
  result: BacktestResult | null
  marketSyminfo?: Syminfo | null
  scriptMetadata: ScriptMetadata | null
  contextKey?: string
  viewRange?: ChartViewRange
  priceRanges?: ChartPriceRanges
  priceScaleMargins?: { top: number; bottom: number }
  indicatorScaleMargins?: { top: number; bottom: number }
  barIndexOffset?: number
  showVolume?: boolean
  paneProportions?: PaneProportions
  hideLabels?: boolean
  hideGrid?: boolean
  gridLineTimes?: number[]
  priceScaleWidth?: number
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
  onRequestMoreHistory?: (request: HistoryRequest) => Promise<number>
  onReady?: () => void
}

export default function ChartCanvas({
  bars,
  result,
  marketSyminfo,
  scriptMetadata,
  contextKey = '',
  viewRange,
  priceRanges,
  priceScaleMargins,
  indicatorScaleMargins,
  barIndexOffset,
  showVolume = true,
  paneProportions,
  hideLabels = false,
  hideGrid = false,
  gridLineTimes,
  priceScaleWidth,
  priceTicks,
  indicatorPriceTicks,
  onRequestMoreHistory,
  onReady,
}: ChartCanvasProps) {
  const { themeId } = useThemeStore()
  const seriesRef = useRef<ISeriesApi<any, any, any>[]>([])
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const primitivesRef = useRef<Array<{ series: ISeriesApi<any, any, any>; primitive: ChartPrimitive }>>([])
  const structureRef = useRef<ChartStructure | null>(null)
  const structureKeyRef = useRef<string | null>(null)
  const persistedRangeRef = useRef<LogicalRange | null>(null)
  const autoScrollRef = useRef(true)
  const barsRef = useRef<OhlcvBar[]>(bars)
  const needsRangeRestoreRef = useRef(false)
  const priceLinesRef = useRef<Array<{ series: ISeriesApi<any, any, any>; line: PriceLineHandle }>>(
    []
  )
  const historyLoadingRef = useRef(false)
  const pendingRangeRef = useRef<{ from: number; to: number; shift: number } | null>(null)
  const lastHistoryTimeRef = useRef<number | null>(null)
  const lastBarTimeRef = useRef<number | null>(null)
  const shouldFitRef = useRef(true)
  const prevContextRef = useRef(contextKey)
  const readyNotifiedRef = useRef(false)

  const safeResult = useMemo(() => buildSafeResult(result), [result])
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const mainPriceFormat = useMemo(() => resolveMainPriceFormat(syminfo, bars), [syminfo, bars])
  const priceLabelFormatter = useMemo(
    () => (value: number) => formatPriceValue(value, mainPriceFormat),
    [mainPriceFormat]
  )
  const hasData = bars.length > 0
  const effectiveBarSpacing = viewRange?.barSpacing ?? 6
  const normalizedLeftOffset = normalizeOffsetToBars(viewRange?.leftOffset, effectiveBarSpacing)
  const normalizedRightOffset = normalizeOffsetToBars(viewRange?.rightOffset, effectiveBarSpacing)
  const normalizedPriceScaleMargins = normalizeScaleMargins(priceScaleMargins)
  const normalizedIndicatorScaleMargins = normalizeScaleMargins(indicatorScaleMargins)
  const viewRangeFromIndex = viewRange?.fromIndex
  const viewRangeToIndex = viewRange?.toIndex
  const hasLogicalRange = Boolean(
    Number.isFinite(viewRangeFromIndex) &&
      Number.isFinite(viewRangeToIndex) &&
      (viewRangeToIndex ?? 0) > (viewRangeFromIndex ?? 0)
  )
  const useLogicalRange = Boolean(
    hasLogicalRange || (viewRange && (normalizedLeftOffset !== 0 || normalizedRightOffset !== 0))
  )
  const effectiveRightOffset = useLogicalRange ? 0 : viewRange ? normalizedRightOffset : 6
  const useCustomVertGrid = !hideGrid && Boolean(gridLineTimes && gridLineTimes.length > 0)
  const useCustomHorzGrid = !hideGrid && Boolean(
    (priceTicks && priceTicks.length > 0) ||
      (indicatorPriceTicks && indicatorPriceTicks.length > 0)
  )
  const showScales = !hideLabels
  const structureKey = useMemo(
    () =>
      buildStructureKey({
        safeResult,
        scriptMetadata,
        showVolume,
        paneProportions,
      }),
    [safeResult, scriptMetadata, showVolume, paneProportions]
  )

  const chartOptions = useMemo(
    () =>
      buildChartOptions({
        hideLabels,
        hideGrid,
        showScales,
        useCustomVertGrid,
        useCustomHorzGrid,
        priceScaleWidth,
        priceScaleMargins: normalizedPriceScaleMargins ?? null,
        rightOffset: effectiveRightOffset,
        barSpacing: effectiveBarSpacing,
        minBarSpacing: 0.02,
      }),
    [
      effectiveBarSpacing,
      effectiveRightOffset,
      hideLabels,
      hideGrid,
      useCustomVertGrid,
      useCustomHorzGrid,
      priceScaleWidth,
      normalizedPriceScaleMargins,
      showScales,
      themeId,
    ]
  )
  const { containerRef, chartRef, chartReady } = useChartInstance(chartOptions)

  useEffect(() => {
    barsRef.current = bars
  }, [bars])

  useEffect(() => {
    if (prevContextRef.current !== contextKey) {
      shouldFitRef.current = true
      prevContextRef.current = contextKey
      pendingRangeRef.current = null
      lastHistoryTimeRef.current = null
      lastBarTimeRef.current = null
      readyNotifiedRef.current = false
      structureKeyRef.current = null
      structureRef.current = null
      persistedRangeRef.current = null
      needsRangeRestoreRef.current = false
    }
  }, [contextKey])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady || viewRange) return
    const timeScale = chart.timeScale()
    const handleRangeChange = (range: LogicalRange | null) => {
      if (!range) return
      if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return
      persistedRangeRef.current = { from: range.from, to: range.to }
      const lastIndex = barsRef.current.length - 1
      if (lastIndex >= 0) {
        autoScrollRef.current = range.to >= lastIndex - 1
      } else {
        autoScrollRef.current = true
      }
    }
    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
  }, [chartReady, viewRange])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const latestBarTime = bars[bars.length - 1]?.time ?? null
    const prevBarTime = lastBarTimeRef.current
    const newBarAdded =
      latestBarTime !== null && prevBarTime !== null && latestBarTime > prevBarTime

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
      formatPrice: priceLabelFormatter,
    })

    primitivesRef.current = renderResult.attachments.primitives
    priceLinesRef.current = renderResult.attachments.priceLines
    markersRef.current = renderResult.attachments.markers
    if (renderResult.attachments.createdSeries.length > 0) {
      seriesRef.current.push(...renderResult.attachments.createdSeries)
    }

    const hasViewRange =
      viewRange && Number.isFinite(viewRange.from) && Number.isFinite(viewRange.to)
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
        chart.timeScale().setVisibleLogicalRange({
          from: (viewRangeFromIndex ?? 0) - normalizedLeftOffset,
          to: (viewRangeToIndex ?? 0) + normalizedRightOffset,
        })
      } else {
        const fromIndex = findBarIndexByTime(bars, viewRange.from)
        const toIndex = findBarIndexByTime(bars, viewRange.to)
        if (useLogicalRange && fromIndex !== null && toIndex !== null) {
          chart.timeScale().setVisibleLogicalRange({
            from: fromIndex - normalizedLeftOffset,
            to: toIndex + normalizedRightOffset,
          })
        } else {
          chart.timeScale().setVisibleRange({
            from: toTimestamp(viewRange.from),
            to: toTimestamp(viewRange.to),
          })
        }
      }
      shouldFitRef.current = false
    } else if (
      needsRangeRestoreRef.current &&
      persistedRangeRef.current &&
      !pendingRangeRef.current
    ) {
      chart.timeScale().setVisibleLogicalRange(persistedRangeRef.current)
      needsRangeRestoreRef.current = false
      shouldFitRef.current = false
    } else if (
      persistedRangeRef.current &&
      !pendingRangeRef.current &&
      !autoScrollRef.current
    ) {
      chart.timeScale().setVisibleLogicalRange(persistedRangeRef.current)
      shouldFitRef.current = false
    } else if (shouldFitRef.current && !pendingRangeRef.current) {
      chart.timeScale().fitContent()
      shouldFitRef.current = false
    } else if (!pendingRangeRef.current && autoScrollRef.current && newBarAdded) {
      const timeScale = chart.timeScale()
      if (typeof timeScale.scrollToRealTime === 'function') {
        timeScale.scrollToRealTime()
      }
    }
    lastBarTimeRef.current = latestBarTime
    if (hasData && !readyNotifiedRef.current) {
      readyNotifiedRef.current = true
      if (onReady) {
        onReady()
      }
    }
  }, [
    bars,
    barIndexOffset,
    hasData,
    safeResult,
    scriptMetadata,
    chartReady,
    onReady,
    viewRange,
    priceRanges,
    showVolume,
    gridLineTimes,
    priceTicks,
    indicatorPriceTicks,
    normalizedIndicatorScaleMargins,
    effectiveBarSpacing,
    paneProportions,
    hideLabels,
    hideGrid,
    normalizedLeftOffset,
    normalizedRightOffset,
    mainPriceFormat,
    priceLabelFormatter,
    hasLogicalRange,
    useLogicalRange,
    viewRangeFromIndex,
    viewRangeToIndex,
    structureKey,
    themeId,
  ])
  useEffect(() => {
    if (!onRequestMoreHistory) return
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const timeScale = chart.timeScale()

    const handleRangeChange = async () => {
      if (historyLoadingRef.current) return
      if (bars.length < 5) return
      const range = timeScale.getVisibleLogicalRange()
      if (!range) return
      if (range.from > 10) return

      const earliest = bars[0]?.time
      if (!earliest) return
      if (lastHistoryTimeRef.current === earliest) return

      historyLoadingRef.current = true
      lastHistoryTimeRef.current = earliest
      pendingRangeRef.current = { from: range.from, to: range.to, shift: 0 }

      try {
        const added = await onRequestMoreHistory({ earliestTime: earliest, range })
        if (added > 0) {
          if (pendingRangeRef.current) {
            pendingRangeRef.current.shift = added
          }
        } else {
          pendingRangeRef.current = null
        }
      } catch {
        pendingRangeRef.current = null
      } finally {
        historyLoadingRef.current = false
      }
    }

    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    return () => {
      timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
    }
  }, [chartReady, bars, onRequestMoreHistory])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !pendingRangeRef.current) return
    const range = pendingRangeRef.current
    pendingRangeRef.current = null
    if (Number.isFinite(range.from) && Number.isFinite(range.to)) {
      chart
        .timeScale()
        .setVisibleLogicalRange({ from: range.from + range.shift, to: range.to + range.shift })
    } else if (shouldFitRef.current) {
      chart.timeScale().fitContent()
      shouldFitRef.current = false
    }
  }, [bars.length])

  return (
    <div className="h-full w-full relative">
      {!hasData && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          No data - loading market history...
        </div>
      )}
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  )
}
