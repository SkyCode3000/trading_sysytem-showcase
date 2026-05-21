import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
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
  type BotChartOrderLevel,
  type BotChartTradeMarker,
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
  botSessionDividerTime?: number | null
  botTradeMarkers?: BotChartTradeMarker[]
  botOrderLevels?: BotChartOrderLevel[]
  onBotOrderLevelPreview?: (levelId: string, price: number) => void
  onBotOrderLevelCommit?: (levelId: string, price: number) => void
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
  botSessionDividerTime,
  botTradeMarkers,
  botOrderLevels,
  onBotOrderLevelPreview,
  onBotOrderLevelCommit,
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
  const outerRef = useRef<HTMLDivElement | null>(null)
  const activeDragRef = useRef<{ levelId: string; pointerId: number } | null>(null)
  const [draggingLevelId, setDraggingLevelId] = useState<string | null>(null)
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
        botSessionDividerTime,
        botTradeMarkers,
        botOrderLevels,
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
    botSessionDividerTime,
    botTradeMarkers,
    botOrderLevels,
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

  const priceFromPointer = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): number | null => {
      const root = outerRef.current
      const series = chartRefs.structureRef.current?.candleSeries
      if (!root || !series) return null
      const rect = root.getBoundingClientRect()
      const y = event.clientY - rect.top
      const price = series.coordinateToPrice(y)
      return typeof price === 'number' && Number.isFinite(price) ? price : null
    },
    [chartRefs.structureRef],
  )

  const nearestLevelId = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): string | null => {
      const root = outerRef.current
      const series = chartRefs.structureRef.current?.candleSeries
      if (!root || !series || !botOrderLevels || botOrderLevels.length === 0) return null
      const rect = root.getBoundingClientRect()
      const pointerY = event.clientY - rect.top
      let nearest: { id: string; distance: number } | null = null
      for (const level of botOrderLevels) {
        if (!level.editable || !Number.isFinite(level.price)) continue
        const y = series.priceToCoordinate(level.price)
        if (y === null) continue
        const distance = Math.abs(Number(y) - pointerY)
        if (distance <= 10 && (!nearest || distance < nearest.distance)) {
          nearest = { id: level.id, distance }
        }
      }
      return nearest?.id ?? null
    },
    [botOrderLevels, chartRefs.structureRef],
  )

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const levelId = nearestLevelId(event)
      if (!levelId) return
      activeDragRef.current = { levelId, pointerId: event.pointerId }
      setDraggingLevelId(levelId)
      event.currentTarget.setPointerCapture(event.pointerId)
      event.preventDefault()
      event.stopPropagation()
    },
    [nearestLevelId],
  )

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = activeDragRef.current
      if (!active || active.pointerId !== event.pointerId) return
      const price = priceFromPointer(event)
      if (price !== null) {
        onBotOrderLevelPreview?.(active.levelId, price)
      }
      event.preventDefault()
      event.stopPropagation()
    },
    [onBotOrderLevelPreview, priceFromPointer],
  )

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = activeDragRef.current
      if (!active || active.pointerId !== event.pointerId) return
      const price = priceFromPointer(event)
      activeDragRef.current = null
      setDraggingLevelId(null)
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      if (price !== null) {
        onBotOrderLevelCommit?.(active.levelId, price)
      }
      event.preventDefault()
      event.stopPropagation()
    },
    [onBotOrderLevelCommit, priceFromPointer],
  )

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
    <div
      ref={outerRef}
      className="h-full w-full relative"
      onPointerDownCapture={handlePointerDown}
      onPointerMoveCapture={handlePointerMove}
      onPointerUpCapture={finishDrag}
      onPointerCancelCapture={finishDrag}
      style={draggingLevelId ? { cursor: 'ns-resize' } : undefined}
    >
      {!hasData && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          No data - loading market history...
        </div>
      )}
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  )
}
