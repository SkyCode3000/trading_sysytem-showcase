import { useCallback, useEffect, useMemo } from 'react'
import { shallow } from 'zustand/shallow'
import { useThemeStore } from '../store/themeStore'
import type {
  BacktestResult,
  OhlcvBar,
  PlotStyle,
  StyleSettings,
  VisibilitySettings,
} from '../store/appStore'
import type { ScriptMetadata, Syminfo } from '../lib/api'
import type { StrategyXRaySnapshot } from '../lib/strategyXRay'
import { mergeSyminfo } from '../lib/syminfo'
import { buildChartOptions } from './chartCanvas/chartOptions'
import { normalizeOffsetToBars, normalizeScaleMargins } from './chartCanvas/helpers'
import { type PaneProportions } from './chartCanvas/panes'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { buildSafeResult } from './chartCanvas/safeResult'
import { buildStructureKey } from './chartCanvas/structureKey'
import {
  type ChartPriceRanges,
  type ChartViewRange,
  type HistoryLoadResult,
  type HistoryRequest,
} from './chartCanvas/types'
import { renderChartCycle } from './chartCanvas/renderCycle'
import { useChartCanvasRefs } from './chartCanvas/useChartCanvasRefs'
import { useChartInstance } from './chartCanvas/useChartInstance'
import { useChartRangeTracking } from './chartCanvas/useRangeTracking'
import { useFutureRightReserve } from './chartCanvas/useFutureRightReserve'
import { useHistoryLoader } from './chartCanvas/useHistoryLoader'
import { usePageVisibility } from './chartCanvas/usePageVisibility'
import { useRangeClamp } from './chartCanvas/useRangeClamp'
import { resolveIndicatorVisibility } from './chartCanvas/visibility'

type ChartCanvasProps = {
  bars: OhlcvBar[]
  result: BacktestResult | null
  strategyXRay?: StrategyXRaySnapshot | null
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
  backgroundColor?: string
  backgroundTopColor?: string
  backgroundBottomColor?: string
  gridColor?: string
  onRequestMoreHistory?: (request: HistoryRequest) => Promise<HistoryLoadResult>
  onReady?: () => void
}

export default function ChartCanvas({
  bars,
  result,
  strategyXRay,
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
  backgroundColor,
  backgroundTopColor,
  backgroundBottomColor,
  gridColor,
  onRequestMoreHistory,
  onReady,
}: ChartCanvasProps) {
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const chartRefs = useChartCanvasRefs({ bars, contextKey })
  const pageVisible = usePageVisibility()

  const safeResult = useMemo(() => buildSafeResult(result), [result])
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo],
  )
  const mainPriceFormat = useMemo(() => resolveMainPriceFormat(syminfo, bars), [syminfo, bars])
  const priceLabelFormatter = useMemo(
    () => (value: number) => formatPriceValue(value, mainPriceFormat),
    [mainPriceFormat],
  )
  const hasData = bars.length > 0
  const effectiveBarSpacing = viewRange?.barSpacing ?? 6
  const normalizedLeftOffset = normalizeOffsetToBars(viewRange?.leftOffset, effectiveBarSpacing)
  const normalizedRightOffset = normalizeOffsetToBars(viewRange?.rightOffset, effectiveBarSpacing)
  const normalizedPriceScaleMargins = normalizeScaleMargins(priceScaleMargins)
  const normalizedIndicatorScaleMargins = normalizeScaleMargins(indicatorScaleMargins)
  const viewRangeFromIndex = viewRange?.fromIndex
  const viewRangeToIndex = viewRange?.toIndex
  const futureRightReserve = useFutureRightReserve({
    barsLength: bars.length,
    barIndexOffset,
    safeResult,
  })
  const hasLogicalRange = Boolean(
    Number.isFinite(viewRangeFromIndex) &&
      Number.isFinite(viewRangeToIndex) &&
      (viewRangeToIndex ?? 0) > (viewRangeFromIndex ?? 0),
  )
  const useLogicalRange = Boolean(
    hasLogicalRange || (viewRange && (normalizedLeftOffset !== 0 || normalizedRightOffset !== 0)),
  )
  const effectiveRightOffset = useLogicalRange
    ? 0
    : Math.max(viewRange ? normalizedRightOffset : 6, futureRightReserve + 2)
  const useCustomVertGrid = !hideGrid && Boolean(gridLineTimes && gridLineTimes.length > 0)
  const useCustomHorzGrid = !hideGrid && Boolean(
    (priceTicks && priceTicks.length > 0) ||
      (indicatorPriceTicks && indicatorPriceTicks.length > 0),
  )
  const showScales = !hideLabels
  const indicatorVisible = useMemo(
    () => resolveIndicatorVisibility(visibilitySettings, timeframe),
    [visibilitySettings, timeframe],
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
    [safeResult, scriptMetadata, showVolume, paneProportions, plotStyles],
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
      backgroundColor,
      backgroundTopColor,
      backgroundBottomColor,
      gridColor,
    })
  }, [
    backgroundColor,
    backgroundTopColor,
    backgroundBottomColor,
    effectiveBarSpacing,
    effectiveRightOffset,
    gridColor,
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

  const applyRangeUpdate = useCallback(
    (action: () => void) => {
      chartRefs.suppressRangeTrackingRef.current = true
      action()
      window.requestAnimationFrame(() => {
        chartRefs.suppressRangeTrackingRef.current = false
      })
    },
    [chartRefs],
  )

  useChartRangeTracking({
    chartRef,
    chartReady,
    viewRange,
    barsRef: chartRefs.barsRef,
    persistedRangeRef: chartRefs.persistedRangeRef,
    autoScrollRef: chartRefs.autoScrollRef,
    suppressRangeTrackingRef: chartRefs.suppressRangeTrackingRef,
    futureRightReserve,
  })

  useRangeClamp({
    chartRef,
    chartReady,
    viewRange,
    barsRef: chartRefs.barsRef,
    autoScrollRef: chartRefs.autoScrollRef,
    futureRightReserve,
  })

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return

    if (chartRefs.renderFrameRef.current !== null) {
      window.cancelAnimationFrame(chartRefs.renderFrameRef.current)
      chartRefs.renderFrameRef.current = null
    }

    if (!pageVisible) {
      chartRefs.pendingRenderRef.current = true
      return
    }

    chartRefs.pendingRenderRef.current = false
    chartRefs.renderFrameRef.current = window.requestAnimationFrame(() => {
      chartRefs.renderFrameRef.current = null
      const nextChart = chartRef.current
      if (!nextChart) return
      if (!pageVisible) {
        chartRefs.pendingRenderRef.current = true
        return
      }

      renderChartCycle({
        chart: nextChart,
        hasData,
        bars,
        safeResult,
        resultBarIndexContext: result
          ? {
              sourceBarIndexOffset: result.sourceBarIndexOffset,
              barsContextLength: result.barsContextLength,
            }
          : null,
        strategyXRay,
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
        normalizedPriceScaleMargins,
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
        refs: chartRefs,
      })
    })

    return () => {
      if (chartRefs.renderFrameRef.current !== null) {
        window.cancelAnimationFrame(chartRefs.renderFrameRef.current)
        chartRefs.renderFrameRef.current = null
      }
    }
  }, [
    chartReady,
    chartRef,
    chartRefs,
    hasData,
    bars,
    safeResult,
    result,
    strategyXRay,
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
    normalizedPriceScaleMargins,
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
    pageVisible,
  ])

  useHistoryLoader({
    chartRef,
    chartReady,
    bars,
    onRequestMoreHistory,
    historyLoadingRef: chartRefs.historyLoadingRef,
    pendingRangeRef: chartRefs.pendingRangeRef,
    lastHistoryTimeRef: chartRefs.lastHistoryTimeRef,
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
