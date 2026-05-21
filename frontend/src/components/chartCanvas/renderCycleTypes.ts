import type { IChartApi, ISeriesMarkersPluginApi, Time } from 'lightweight-charts'
import type { MutableRefObject } from 'react'
import type { ScriptMetadata } from '../../lib/api'
import type { StrategyXRaySnapshot } from '../../lib/strategyXRay'
import type { OhlcvBar, PlotStyle, StyleSettings } from '../../store/appStore'
import type { PaneProportions } from './panes'
import type { SafeResult } from './safeResult'
import type { SeriesPriceFormat } from './priceFormat'
import type { ChartPrimitive, PriceLineHandle } from './render'
import type { LogicalRange } from './range'
import type { ChartPriceRanges, ChartViewRange } from './types'
import type { BotChartOrderLevel, BotChartTradeMarker } from './types'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'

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

export type RenderCycleInput = {
  chart: IChartApi
  hasData: boolean
  bars: OhlcvBar[]
  safeResult: SafeResult
  resultBarIndexContext?: { sourceBarIndexOffset?: number; barsContextLength?: number } | null
  strategyXRay?: StrategyXRaySnapshot | null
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
  normalizedPriceScaleMargins?: { top: number; bottom: number } | null
  normalizedIndicatorScaleMargins?: { top: number; bottom: number } | null
  botSessionDividerTime?: number | null
  botTradeMarkers?: BotChartTradeMarker[]
  botOrderLevels?: BotChartOrderLevel[]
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
