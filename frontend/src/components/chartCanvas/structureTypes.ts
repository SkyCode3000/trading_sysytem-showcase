import type {
  IChartApi,
  IPriceLine,
  ISeriesMarkersPluginApi,
  Time,
} from 'lightweight-charts'
import type {
  BoxObject,
  LabelObject,
  LineFillObject,
  LineObject,
  PolylineObject,
  ScriptMetadata,
  TableObject,
} from '../../lib/api'
import type { PlotStyle as PlotStyleOverride } from '../../store/appStore'
import type { PaneProportions } from './panes'
import type { PaneObjectsInput, PaneObjectsPrimitive } from './objects'
import type { SeriesPriceFormat } from './priceFormat'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { PriceGridLinesPrimitive, TimeGridLinesPrimitive } from './gridLines'
import type { PlotMarkersPrimitive } from './markers'
import type { SessionDividerPrimitive } from './sessionDivider'
import type { BotOrderLevelsPrimitive } from './botOrderLevels'

export type PlotMarkerAttachment = {
  series: AnySeriesApi
  primitive: PlotMarkersPrimitive
}

export type PlotSeriesState =
  | { kind: 'histogram'; series: AnySeriesApi }
  | {
      kind: 'area'
      fillSeries: AnySeriesApi
      lineSeries: AnySeriesApi
    }
  | { kind: 'line'; series: AnySeriesApi }

export type ChartStructure = {
  candleSeries: AnySeriesApi
  volumeSeries: AnySeriesApi | null
  indicatorSeries: AnySeriesApi | null
  indicatorPaneIndex: number
  volumePaneIndex: number | null
  plotSeries: Map<string, PlotSeriesState>
  plotBars: Map<string, AnySeriesApi>
  plotCandles: Map<string, AnySeriesApi>
  fillSeries: Map<string, AnySeriesApi>
  mainPaneObjectsPrimitive: PaneObjectsPrimitive | null
  indicatorPaneObjectsPrimitive: PaneObjectsPrimitive | null
  indicatorPaneObjectsPrimitiveSeries: AnySeriesApi | null
  indicatorPaneObjectsSeries: AnySeriesApi | null
  tradeMarkersPrimitive: PlotMarkersPrimitive | null
  tradeMarkersSource: SafeResult['trades'] | null
  tradeMarkersBarsSource: readonly unknown[] | null
  tradeMarkersBarIndexOffset: number
  tradeMarkersResultBarIndexOffset: number | null
  tradeMarkersResultBarsContextLength: number | null
  tradeMarkersVisible: boolean
  tradeMarkersShowQuantity: boolean
  xRayMarkersPrimitive: ISeriesMarkersPluginApi<Time> | null
  xRayMarkersSourceKey: string | null
  botTradeMarkersPrimitive: ISeriesMarkersPluginApi<Time> | null
  botTradeMarkersSourceKey: string | null
  botOrderLevelsPrimitive: BotOrderLevelsPrimitive | null
  botOrderPriceLines: Array<{ series: AnySeriesApi; line: IPriceLine; levelId: string }>
  botOrderLevelsSourceKey: string | null
  sessionDividerPrimitive: SessionDividerPrimitive | null
  sessionDividerSource: number | null
  hlinePriceLines: Array<{ series: AnySeriesApi; line: IPriceLine }>
  hlineSeries: AnySeriesApi | null
  hlineCarrierSeries: AnySeriesApi | null
  hlineCarrierBarsSource: readonly unknown[] | null
  hlineCarrierPricesKey: string | null
  hlineSource: SafeResult['hlines'] | null
  hlineVisible: boolean
  hlineShowLabels: boolean
  candleBarsSource: readonly unknown[] | null
  candleBarcolorsSource: readonly unknown[] | null
  candleShowIndicator: boolean
  volumeBarsSource: readonly unknown[] | null
  plotSeriesDataRefs: Map<
    string,
    {
      bars: readonly unknown[] | null
      values: readonly unknown[] | null
      colors: readonly unknown[] | null
      plot: unknown
      barIndexOffset: number
      visible: boolean
      colorKey: string
      lineVisible: boolean
      markerShape: string | null
      markerSize: number
    }
  >
  plotMarkerPrimitives: Map<string, PlotMarkerAttachment>
  fillSeriesDataRefs: Map<
    string,
    {
      bars: readonly unknown[] | null
      plot1: unknown
      plot2: unknown
      values1: readonly unknown[] | null
      values2: readonly unknown[] | null
      colors: readonly unknown[] | null
      topValues: readonly unknown[] | null
      bottomValues: readonly unknown[] | null
      topColors: readonly unknown[] | null
      bottomColors: readonly unknown[] | null
      barIndexOffset: number
      showLast: number | null
      fillGaps: boolean
      visible: boolean
    }
  >
  candleSeriesOptionsKey: string | null
  volumeSeriesOptionsKey: string | null
  plotSeriesOptionKeys: Map<string, string>
  plotBarsOptionKeys: Map<string, string>
  plotCandlesOptionKeys: Map<string, string>
  fillSeriesOptionKeys: Map<string, string>
  plotDefsSource: SafeResult['plotDefinitions'] | null
  plotDefMapCache: Map<string, SafeResult['plotDefinitions'][number]>
  plotIndexByIdCache: Map<string, number>
  objectPaneSplitCache:
    | {
        overlayEnabled: boolean
        lines: LineObject[]
        labels: LabelObject[]
        boxes: BoxObject[]
        polylines: PolylineObject[]
        tables: TableObject[]
        linefills: LineFillObject[]
        mainLines: LineObject[]
        indicatorLines: LineObject[]
        linePane: Map<number, 'main' | 'indicator'>
        mainLabels: LabelObject[]
        indicatorLabels: LabelObject[]
        mainBoxes: BoxObject[]
        indicatorBoxes: BoxObject[]
        mainPolylines: PolylineObject[]
        indicatorPolylines: PolylineObject[]
        mainTables: TableObject[]
        indicatorTables: TableObject[]
        mainLinefills: LineFillObject[]
        indicatorLinefills: LineFillObject[]
      }
    | null
  objectInputCache:
    | {
        bars: readonly unknown[]
        barIndexOffset: number | undefined
        mainBgcolors: readonly unknown[]
        indicatorBgcolors: readonly unknown[]
        mainLines: LineObject[]
        indicatorLines: LineObject[]
        mainLabels: LabelObject[]
        indicatorLabels: LabelObject[]
        mainBoxes: BoxObject[]
        indicatorBoxes: BoxObject[]
        mainPolylines: PolylineObject[]
        indicatorPolylines: PolylineObject[]
        mainLinefills: LineFillObject[]
        indicatorLinefills: LineFillObject[]
        mainTables: TableObject[]
        indicatorTables: TableObject[]
        mainInput: PaneObjectsInput
        indicatorInput: PaneObjectsInput
      }
    | null
  mainTimeGridPrimitive: TimeGridLinesPrimitive | null
  indicatorTimeGridPrimitive: TimeGridLinesPrimitive | null
  volumeTimeGridPrimitive: TimeGridLinesPrimitive | null
  mainTimeGridSeries: AnySeriesApi | null
  indicatorTimeGridSeries: AnySeriesApi | null
  volumeTimeGridSeries: AnySeriesApi | null
  mainPriceGridPrimitive: PriceGridLinesPrimitive | null
  indicatorPriceGridPrimitive: PriceGridLinesPrimitive | null
  mainPriceGridSeries: AnySeriesApi | null
  indicatorPriceGridSeries: AnySeriesApi | null
  timeGridSource: number[] | null
  mainTimeGridSource: number[] | null
  indicatorTimeGridSource: number[] | null
  volumeTimeGridSource: number[] | null
  mainPriceTicksSource: number[] | null
  indicatorPriceTicksSource: number[] | null
  plotBarsDataRefs: Map<string, { bars: readonly unknown[] | null; plot: unknown; barIndexOffset: number; visible: boolean }>
  plotCandlesDataRefs: Map<string, { bars: readonly unknown[] | null; plot: unknown; barIndexOffset: number; visible: boolean }>
}

export type BuildChartStructureInput = {
  chart: IChartApi
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showVolume: boolean
  paneProportions?: PaneProportions
  effectiveBarSpacing: number
  mainPriceFormat: SeriesPriceFormat | null
  plotStyles?: Record<string, PlotStyleOverride> | null
}

export type BuildChartStructureResult = {
  structure: ChartStructure
  series: AnySeriesApi[]
}
