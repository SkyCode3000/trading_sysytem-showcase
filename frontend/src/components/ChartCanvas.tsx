import type { ISeriesApi, ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useThemeStore } from '../store/themeStore'
import { shallow } from 'zustand/shallow'
import type { BacktestResult, OhlcvBar } from '../store/appStore'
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
import { type LogicalRange } from './chartCanvas/range'
import {
  type ChartPriceRanges,
  type ChartViewRange,
  type HistoryRequest,
} from './chartCanvas/types'
import { useChartRangeTracking } from './chartCanvas/useRangeTracking'
import { useHistoryLoader } from './chartCanvas/useHistoryLoader'
import { usePendingRangeRestore } from './chartCanvas/usePendingRange'
import { renderChartCycle, type ChartRenderRefs } from './chartCanvas/renderCycle'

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
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const seriesRef = useRef<ISeriesApi<any, any, any>[]>([])
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const primitivesRef = useRef<Array<{ series: ISeriesApi<any, any, any>; primitive: ChartPrimitive }>>([])
  const structureRef = useRef<ChartStructure | null>(null)
  const structureKeyRef = useRef<string | null>(null)
  const persistedRangeRef = useRef<LogicalRange | null>(null)
  const autoScrollRef = useRef(true)
  const suppressRangeTrackingRef = useRef(false)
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
        minBarSpacing: 0.002,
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
  })

  const renderRefs = useMemo<ChartRenderRefs>(
    () => ({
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
    }),
    []
  )

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return
    renderChartCycle({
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
      refs: renderRefs,
    })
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
    renderRefs,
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

  usePendingRangeRestore({
    chartRef,
    barsLength: bars.length,
    pendingRangeRef,
    shouldFitRef,
    applyRangeUpdate,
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
