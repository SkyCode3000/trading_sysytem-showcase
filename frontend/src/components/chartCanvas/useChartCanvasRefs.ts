import type { ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import { useEffect, useRef, type MutableRefObject } from 'react'
import type { OhlcvBar } from '../../store/appStore'
import type { ChartPrimitive, PriceLineHandle } from './render'
import type { ChartPriceRanges } from './types'
import type { ChartStructure } from './structure'
import type { LogicalRange } from './range'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartRenderRefs } from './renderCycle'

type PendingRangeRefValue = { from?: number; to?: number; shift: number } | null

export type ChartCanvasRefs = ChartRenderRefs & {
  barsRef: MutableRefObject<OhlcvBar[]>
  suppressRangeTrackingRef: MutableRefObject<boolean>
  historyLoadingRef: MutableRefObject<boolean>
  pendingRenderRef: MutableRefObject<boolean>
  renderFrameRef: MutableRefObject<number | null>
  lastHistoryTimeRef: MutableRefObject<number | null>
}

interface UseChartCanvasRefsInput {
  bars: OhlcvBar[]
  contextKey: string
}

export const useChartCanvasRefs = ({ bars, contextKey }: UseChartCanvasRefsInput) => {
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
  const pendingRangeRef = useRef<PendingRangeRefValue>(null)
  const lastHistoryTimeRef = useRef<number | null>(null)
  const lastBarTimeRef = useRef<number | null>(null)
  const shouldFitRef = useRef(true)
  const prevContextRef = useRef(contextKey)
  const readyNotifiedRef = useRef(false)
  const pendingRenderRef = useRef(false)
  const renderFrameRef = useRef<number | null>(null)
  const refsRef = useRef<ChartCanvasRefs | null>(null)

  if (!refsRef.current) {
    refsRef.current = {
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
      barsRef,
      suppressRangeTrackingRef,
      historyLoadingRef,
      pendingRenderRef,
      renderFrameRef,
      lastHistoryTimeRef,
    }
  }

  useEffect(() => {
    barsRef.current = bars
  }, [bars, barsRef])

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
  }, [
    contextKey,
    lastBarTimeRef,
    lastHistoryTimeRef,
    needsPriceRangeRestoreRef,
    needsRangeRestoreRef,
    pendingRangeRef,
    persistedIndicatorPaneIndexRef,
    persistedPriceRangesRef,
    persistedRangeRef,
    prevContextRef,
    rangeHoldUntilRef,
    readyNotifiedRef,
    shouldFitRef,
    skipRangePersistRef,
    structureKeyRef,
    structureRef,
  ])

  useEffect(() => {
    return () => {
      if (renderFrameRef.current !== null) {
        window.cancelAnimationFrame(renderFrameRef.current)
        renderFrameRef.current = null
      }
    }
  }, [renderFrameRef])

  return refsRef.current
}
