import type { ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useThemeStore } from '../store/themeStore'
import { shallow } from 'zustand/shallow'
import type {
  BacktestResult,
  OhlcvBar,
  PlotStyle,
  StyleSettings,
  VisibilitySettings,
} from '../store/appStore'
import type { ScriptMetadata, Syminfo } from '../lib/api'
import { normalizeOffsetToBars, normalizeScaleMargins } from './chartCanvas/helpers'
import { buildSafeResult } from './chartCanvas/safeResult'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'
import { type PaneProportions } from './chartCanvas/panes'
import { buildStructureKey } from './chartCanvas/structureKey'
import { buildChartOptions } from './chartCanvas/chartOptions'
import { useChartInstance } from './chartCanvas/useChartInstance'
import { type ChartStructure } from './chartCanvas/structure'
import { type ChartPrimitive, type PriceLineHandle } from './chartCanvas/render'
import { isNearRightEdge, isValidLogicalRange, type LogicalRange } from './chartCanvas/range'
import {
  type ChartPriceRanges,
  type ChartViewRange,
  type HistoryLoadResult,
  type HistoryRequest,
} from './chartCanvas/types'
import { useChartRangeTracking } from './chartCanvas/useRangeTracking'
import { useHistoryLoader } from './chartCanvas/useHistoryLoader'
import { renderChartCycle, type ChartRenderRefs } from './chartCanvas/renderCycle'
import type { AnySeriesApi } from './chartCanvas/seriesTypes'
import { MAX_BARS_IN_VIEW, clampVisibleRange } from './chartCanvas/rangeLimit'
import { resolveIndicatorVisibility } from './chartCanvas/visibility'

type ChartCanvasProps = {
  bars: OhlcvBar[]
  result: BacktestResult | null
  marketSyminfo?: Syminfo | null
  scriptMetadata: ScriptMetadata | null
  contextKey?: string
  timeframe?: string
  plotStyles?: Record<string, PlotStyle> | null
  styleSettings?: StyleSettings | null
  visibilitySettings?: VisibilitySettings | null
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
  onRequestMoreHistory?: (request: HistoryRequest) => Promise<HistoryLoadResult>
  onReady?: () => void
}

export default function ChartCanvas({
  bars,
  result,
  marketSyminfo,
  scriptMetadata,
  contextKey = '',
  timeframe,
  plotStyles,
  styleSettings,
  visibilitySettings,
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
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const seriesRef = useRef<AnySeriesApi[]>([])
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const primitivesRef = useRef<Array<{ series: AnySeriesApi; primitive: ChartPrimitive }>>([])
  const structureRef = useRef<ChartStructure | null>(null)
  const structureKeyRef = useRef<string | null>(null)
  const persistedRangeRef = useRef<LogicalRange | null>(null)
  const persistedPriceRangesRef = useRef<ChartPriceRanges | null>(null)
  const persistedIndicatorPaneIndexRef = useRef<number | null>(null)
  const autoScrollRef = useRef(true)
  const suppressRangeTrackingRef = useRef(false)
  const barsRef = useRef<OhlcvBar[]>(bars)
  const needsRangeRestoreRef = useRef(false)
  const needsPriceRangeRestoreRef = useRef(false)
  const skipRangePersistRef = useRef(false)
  const priceLinesRef = useRef<Array<{ series: AnySeriesApi; line: PriceLineHandle }>>([])
  const rangeHoldUntilRef = useRef(0)
  const historyLoadingRef = useRef(false)
  const pendingRangeRef = useRef<{ from?: number; to?: number; shift: number } | null>(null)
  const lastHistoryTimeRef = useRef<number | null>(null)
  const lastBarTimeRef = useRef<number | null>(null)
  const shouldFitRef = useRef(true)
  const prevContextRef = useRef(contextKey)
  const readyNotifiedRef = useRef(false)
  const pendingRenderRef = useRef(false)
  const renderFrameRef = useRef<number | null>(null)
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)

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
  const futureRightReserve = useMemo(() => {
    const lastIndex = bars.length - 1
    if (lastIndex < 0) return 0
    const offset = barIndexOffset ?? 0
    let reserve = 0
    const consider = (value?: number | null) => {
      if (!Number.isFinite(value)) return
      reserve = Math.max(reserve, Math.ceil((value as number) + offset - lastIndex))
    }
    ;(safeResult.plotDefinitions ?? []).forEach((plot) => {
      if (plot.offset > 0) reserve = Math.max(reserve, Math.ceil(plot.offset))
    })
    ;(safeResult.lines ?? []).forEach((line) => {
      if (line.xloc !== 'bar_time') {
        consider(line.x1)
        consider(line.x2)
      }
    })
    ;(safeResult.labels ?? []).forEach((label) => {
      if (label.xloc !== 'bar_time') consider(label.x)
    })
    ;(safeResult.boxes ?? []).forEach((box) => {
      if (box.xloc !== 'bar_time') {
        consider(box.left)
        consider(box.right)
      }
    })
    ;(safeResult.polylines ?? []).forEach((poly) => {
      if (poly.xloc !== 'bar_time') {
        poly.points.forEach((point) => consider(point.index))
      }
    })
    return Math.max(0, reserve)
  }, [bars.length, barIndexOffset, safeResult])
  const hasLogicalRange = Boolean(
    Number.isFinite(viewRangeFromIndex) &&
      Number.isFinite(viewRangeToIndex) &&
      (viewRangeToIndex ?? 0) > (viewRangeFromIndex ?? 0)
  )
  const useLogicalRange = Boolean(
    hasLogicalRange || (viewRange && (normalizedLeftOffset !== 0 || normalizedRightOffset !== 0))
  )
  const effectiveRightOffset = useLogicalRange
    ? 0
    : Math.max(viewRange ? normalizedRightOffset : 6, futureRightReserve + 2)
  const useCustomVertGrid = !hideGrid && Boolean(gridLineTimes && gridLineTimes.length > 0)
  const useCustomHorzGrid = !hideGrid && Boolean(
    (priceTicks && priceTicks.length > 0) ||
      (indicatorPriceTicks && indicatorPriceTicks.length > 0)
  )
  const showScales = !hideLabels
  const indicatorVisible = useMemo(
    () => resolveIndicatorVisibility(visibilitySettings, timeframe),
    [visibilitySettings, timeframe]
  )
  const structureKey = useMemo(
    () =>
      buildStructureKey({
        safeResult,
        scriptMetadata,
        showVolume,
        paneProportions,
        plotStyles,
      }),
    [safeResult, scriptMetadata, showVolume, paneProportions, plotStyles]
  )

  const chartOptions = useMemo(() => {
    void themeId
    return buildChartOptions({
      hideLabels,
      hideGrid,
      showScales,
      useCustomVertGrid,
      useCustomHorzGrid,
      priceScaleWidth,
      priceScaleMargins: normalizedPriceScaleMargins ?? null,
      rightOffset: effectiveRightOffset,
      barSpacing: effectiveBarSpacing,
      minBarSpacing: 0.002,
    })
  }, [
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
  ])
  const { containerRef, chartRef, chartReady } = useChartInstance(chartOptions)

  useEffect(() => {
    const handleVisibility = () => {
      setPageVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  useEffect(() => {
    return () => {
      if (renderFrameRef.current !== null) {
        window.cancelAnimationFrame(renderFrameRef.current)
        renderFrameRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    barsRef.current = bars
  }, [bars])

  useEffect(() => {
    if (prevContextRef.current !== contextKey) {
      shouldFitRef.current = true
      skipRangePersistRef.current = true
      prevContextRef.current = contextKey
      pendingRangeRef.current = null
      lastHistoryTimeRef.current = null
      lastBarTimeRef.current = null
      readyNotifiedRef.current = false
      structureKeyRef.current = null
      structureRef.current = null
      persistedRangeRef.current = null
      persistedPriceRangesRef.current = null
      persistedIndicatorPaneIndexRef.current = null
      needsRangeRestoreRef.current = false
      needsPriceRangeRestoreRef.current = false
      rangeHoldUntilRef.current = 0
    }
  }, [contextKey])

  const applyRangeUpdate = useCallback((action: () => void) => {
    suppressRangeTrackingRef.current = true
    action()
    window.requestAnimationFrame(() => {
      suppressRangeTrackingRef.current = false
    })
  }, [])

  useChartRangeTracking({
    chartRef,
    chartReady,
    viewRange,
    barsRef,
    persistedRangeRef,
    autoScrollRef,
    suppressRangeTrackingRef,
    futureRightReserve,
  })

  const rangeClampRef = useRef(false)
  useEffect(() => {
    if (viewRange) return
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const timeScale = chart.timeScale()
    const handleRangeChange = (range: LogicalRange | null) => {
      if (rangeClampRef.current) return
      if (!isValidLogicalRange(range)) return
      const lastIndex = barsRef.current.length - 1
      const rightIndex = lastIndex + futureRightReserve
      const keepRightEdge = autoScrollRef.current || isNearRightEdge(range, rightIndex, 2)
      const clamped = clampVisibleRange(
        range,
        lastIndex,
        MAX_BARS_IN_VIEW,
        keepRightEdge,
        rightIndex
      )
      if (!clamped) return
      rangeClampRef.current = true
      timeScale.setVisibleLogicalRange(clamped)
      window.requestAnimationFrame(() => {
        rangeClampRef.current = false
      })
    }
    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    handleRangeChange(timeScale.getVisibleLogicalRange() as LogicalRange | null)
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
  }, [chartReady, chartRef, viewRange, futureRightReserve])

  const renderRefs = useMemo<ChartRenderRefs>(
    () => ({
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
    }),
    []
  )

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return

    if (renderFrameRef.current !== null) {
      window.cancelAnimationFrame(renderFrameRef.current)
      renderFrameRef.current = null
    }

    if (!pageVisible) {
      pendingRenderRef.current = true
      return
    }

    pendingRenderRef.current = false
    renderFrameRef.current = window.requestAnimationFrame(() => {
      renderFrameRef.current = null
      const nextChart = chartRef.current
      if (!nextChart) return
      if (!pageVisible) {
        pendingRenderRef.current = true
        return
      }

      renderChartCycle({
        chart: nextChart,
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
        formatPrice: priceLabelFormatter,
        onReady,
        applyRangeUpdate,
        hasLogicalRange,
        useLogicalRange,
        viewRangeFromIndex,
        viewRangeToIndex,
        normalizedLeftOffset,
        normalizedRightOffset,
        futureRightReserve,
        refs: renderRefs,
      })
    })

    return () => {
      if (renderFrameRef.current !== null) {
        window.cancelAnimationFrame(renderFrameRef.current)
        renderFrameRef.current = null
      }
    }
  }, [
    chartReady,
    chartRef,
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
    priceLabelFormatter,
    onReady,
    applyRangeUpdate,
    hasLogicalRange,
    useLogicalRange,
    viewRangeFromIndex,
    viewRangeToIndex,
    normalizedLeftOffset,
    normalizedRightOffset,
    futureRightReserve,
    renderRefs,
    pageVisible,
  ])

  useHistoryLoader({
    chartRef,
    chartReady,
    bars,
    onRequestMoreHistory,
    historyLoadingRef,
    pendingRangeRef,
    lastHistoryTimeRef,
  })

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
