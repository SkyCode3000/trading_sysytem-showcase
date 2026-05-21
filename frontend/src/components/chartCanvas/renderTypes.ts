import type {
  IChartApi,
  ISeriesMarkersPluginApi,
  ISeriesPrimitiveBase,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import type { StrategyXRaySnapshot } from '../../lib/strategyXRay'
import type { OhlcvBar, PlotStyle as PlotStyleOverride, StyleSettings } from '../../store/appStore'
import type { SafeResult } from './safeResult'
import type { SeriesPriceFormat } from './priceFormat'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'
import type { BotChartOrderLevel, BotChartTradeMarker } from './types'
export type ChartPrimitive = ISeriesPrimitiveBase<SeriesAttachedParameter<Time>>
export type PriceLineHandle = ReturnType<AnySeriesApi['createPriceLine']>

export type ChartRenderAttachments = {
  createdSeries: AnySeriesApi[]
  primitives: Array<{ series: AnySeriesApi; primitive: ChartPrimitive }>
  priceLines: Array<{ series: AnySeriesApi; line: PriceLineHandle }>
  markers: ISeriesMarkersPluginApi<Time> | null
}

export type ChartRenderContext = {
  chart: IChartApi
  structure: ChartStructure
  bars: OhlcvBar[]
  safeResult: SafeResult
  resultBarIndexContext?: { sourceBarIndexOffset?: number; barsContextLength?: number } | null
  strategyXRay?: StrategyXRaySnapshot | null
  scriptMetadata: ScriptMetadata | null
  barIndexOffset?: number
  hideLabels: boolean
  gridLineTimes?: number[]
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
  indicatorScaleMargins?: { top: number; bottom: number } | null
  botSessionDividerTime?: number | null
  botTradeMarkers?: BotChartTradeMarker[]
  botOrderLevels?: BotChartOrderLevel[]
  mainPriceFormat: SeriesPriceFormat | null
  effectiveBarSpacing: number
  useCustomVertGrid: boolean
  formatPrice?: (value: number) => string
  plotStyles?: Record<string, PlotStyleOverride> | null
  styleSettings?: StyleSettings | null
  indicatorVisible?: boolean
}

export type ChartRenderResult = {
  attachments: ChartRenderAttachments
  indicatorSeries: AnySeriesApi | null
}
