import {
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  type ISeriesMarkersPluginApi,
  LineSeries,
  type IChartApi,
  type IPriceLine,
  type Time,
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
import { TV_THEME } from '../../chart/theme'
import { resolvePaneStretch, type PaneProportions } from './panes'
import {
  isAreaPlot,
  isHistogramPlot,
  lineVisibleForPlot,
  plotStyleFromLineStyle,
  resolvePlotTypeOverride,
  resolvePlotColor,
  resolveHistogramBarWidth,
  resolveLineStyle,
  resolveLineType,
} from './plotSeries'
import { toLineWidth, withAlpha } from './helpers'
import {
  FillBandView,
  HistogramBarsView,
  type HistogramSeriesOptions,
} from './customSeries'
import { PriceGridLinesPrimitive, TimeGridLinesPrimitive } from './gridLines'
import { PlotMarkersPrimitive } from './markers'
import { PaneObjectsPrimitive, type PaneObjectsInput } from './objects'
import type { SafeResult } from './safeResult'
import type { PlotStyle as PlotStyleOverride } from '../../store/appStore'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'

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
  indicatorPaneObjectsSeries: AnySeriesApi | null
  tradeMarkersPrimitive: ISeriesMarkersPluginApi<Time> | null
  tradeMarkersSource: SafeResult['trades'] | null
  tradeMarkersVisible: boolean
  tradeMarkersShowQuantity: boolean
  hlinePriceLines: Array<{ series: AnySeriesApi; line: IPriceLine }>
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
      markerShape: string | null
    }
  >
  plotMarkerPrimitives: Map<string, PlotMarkersPrimitive>
  fillSeriesDataRefs: Map<
    string,
    {
      bars: readonly unknown[] | null
      plot1: unknown
      plot2: unknown
      values1: readonly unknown[] | null
      values2: readonly unknown[] | null
      barIndexOffset: number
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
  mainPriceGridPrimitive: PriceGridLinesPrimitive | null
  indicatorPriceGridPrimitive: PriceGridLinesPrimitive | null
  timeGridSource: number[] | null
  mainPriceTicksSource: number[] | null
  indicatorPriceTicksSource: number[] | null
  plotBarsDataRefs: Map<string, { bars: readonly unknown[] | null; plot: unknown; barIndexOffset: number; visible: boolean }>
  plotCandlesDataRefs: Map<string, { bars: readonly unknown[] | null; plot: unknown; barIndexOffset: number; visible: boolean }>
}

type BuildChartStructureInput = {
  chart: IChartApi
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showVolume: boolean
  paneProportions?: PaneProportions
  effectiveBarSpacing: number
  mainPriceFormat: SeriesPriceFormat | null
  plotStyles?: Record<string, PlotStyleOverride> | null
}

type BuildChartStructureResult = {
  structure: ChartStructure
  series: AnySeriesApi[]
}

export const buildChartStructure = ({
  chart,
  safeResult,
  scriptMetadata,
  showVolume,
  paneProportions,
  effectiveBarSpacing,
  mainPriceFormat,
  plotStyles,
}: BuildChartStructureInput): BuildChartStructureResult => {
  const totalStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const mainPane = chart.panes()[0]
  const hasIndicatorPane = Boolean(scriptMetadata && !scriptMetadata.overlay)
  const hasVolumePane = showVolume
  const { mainStretch, indicatorStretch } = resolvePaneStretch(
    paneProportions,
    hasIndicatorPane,
    hasVolumePane
  )
  mainPane.setStretchFactor(mainStretch)

  let indicatorPaneIndex = 0
  if (hasIndicatorPane) {
    const indicatorPane = chart.addPane()
    indicatorPane.setStretchFactor(indicatorStretch)
    indicatorPaneIndex = indicatorPane.paneIndex()
  }

  let volumePaneIndex: number | null = null
  if (hasVolumePane) {
    const volumePane = chart.addPane()
    volumePane.setStretchFactor(1)
    volumePaneIndex = volumePane.paneIndex()
  }

  const series: AnySeriesApi[] = []

  const candleSeries = chart.addSeries(
    CandlestickSeries,
    {
      upColor: TV_THEME.up,
      downColor: TV_THEME.down,
      wickUpColor: TV_THEME.up,
      wickDownColor: TV_THEME.down,
      borderUpColor: TV_THEME.up,
      borderDownColor: TV_THEME.down,
    },
    0
  )
  series.push(candleSeries)

  let volumeSeries: AnySeriesApi | null = null
  if (volumePaneIndex !== null) {
    volumeSeries = chart.addSeries(
      HistogramSeries,
      {
        priceScaleId: 'volume',
        base: 0,
        priceLineVisible: false,
        lastValueVisible: false,
      },
      volumePaneIndex
    )
    series.push(volumeSeries)
  }

  const plotSeries = new Map<string, PlotSeriesState>()
  const plotDefs = safeResult.plotDefinitions || []
  const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
  const plotIndexById = new Map(plotDefs.map((plot, index) => [plot.id, index]))
  const plotBuildMeta = plotDefs.map((plot, index) => {
    const plotStyle = plotStyles?.[plot.id]
    const effectivePlotType = resolvePlotTypeOverride(plot.plot_type, plotStyle?.seriesType)
    const baseColor = resolvePlotColor(plot, index)
    const opacity = Math.min(Math.max(plotStyle?.opacity ?? 100, 0), 100) / 100
    const color = withAlpha(plotStyle?.color ?? baseColor, opacity)
    const lineWidth = plotStyle?.thickness ?? plot.linewidth
    const lineStyle = plotStyleFromLineStyle(plotStyle?.lineStyle, plot.style)
    const targetPaneIndex = plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
    const plotPriceFormat = resolvePlotPriceFormat(plot, targetPaneIndex, mainPriceFormat)
    const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)
    const resolvedLineWidth = toLineWidth(lineWidth)
    const resolvedLineStyle = resolveLineStyle(lineStyle)
    const resolvedLineType = resolveLineType(effectivePlotType)
    const resolvedLineVisible = lineVisibleForPlot(effectivePlotType)
    const histogramOptions = isHistogramPlot(effectivePlotType)
      ? ({
          color,
          baseValue: plot.histbase ?? 0,
          barWidth: resolveHistogramBarWidth(
            effectivePlotType,
            lineWidth,
            effectiveBarSpacing
          ),
          ...plotPriceFormatOptions,
        } as HistogramSeriesOptions)
      : null
    const areaFillOptions = isAreaPlot(effectivePlotType)
      ? { color, fillMode: 'gradient', ...plotPriceFormatOptions }
      : null
    const areaLineOptions = isAreaPlot(effectivePlotType)
      ? {
          color,
          lineWidth: resolvedLineWidth,
          lineStyle: resolvedLineStyle,
          lineType: resolvedLineType,
          ...plotPriceFormatOptions,
        }
      : null
    const lineOptions =
      !isHistogramPlot(effectivePlotType) && !isAreaPlot(effectivePlotType)
        ? {
            color,
            lineWidth: resolvedLineWidth,
            lineStyle: resolvedLineStyle,
            lineType: resolvedLineType,
            lineVisible: resolvedLineVisible,
            pointMarkersVisible: false,
            ...plotPriceFormatOptions,
          }
        : null
    return {
      plot,
      effectivePlotType,
      targetPaneIndex,
      histogramOptions,
      areaFillOptions,
      areaLineOptions,
      lineOptions,
    }
  })
  const fillBuildMeta = safeResult.fills
    .map((fill) => {
      const plot1 = plotDefMap.get(fill.plot1_id)
      if (!plot1) return null
      const targetPaneIndex = plot1.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
      const fillPriceFormat = resolvePlotPriceFormat(plot1, targetPaneIndex, mainPriceFormat)
      const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
      return {
        key: `${fill.plot1_id}:${fill.plot2_id}`,
        targetPaneIndex,
        options: { color: TV_THEME.text, fillMode: 'solid', ...fillPriceFormatOptions } as Record<
          string,
          unknown
        >,
      }
    })
    .filter((entry): entry is { key: string; targetPaneIndex: number; options: Record<string, unknown> } =>
      entry !== null
    )
  let indicatorSeries: AnySeriesApi | null = null

  const plotSeriesStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  plotBuildMeta.forEach(
    ({
      plot,
      effectivePlotType,
      targetPaneIndex,
      histogramOptions,
      areaFillOptions,
      areaLineOptions,
      lineOptions,
    }) => {

      if (isHistogramPlot(effectivePlotType)) {
        const seriesApi = chart.addCustomSeries(
          new HistogramBarsView(),
          histogramOptions as HistogramSeriesOptions,
          targetPaneIndex
        )
        series.push(seriesApi)
        plotSeries.set(plot.id, { kind: 'histogram', series: seriesApi })
        if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
          indicatorSeries = seriesApi
        }
        return
      }

      if (isAreaPlot(effectivePlotType)) {
        const fillSeries = chart.addCustomSeries(
          new FillBandView(),
          areaFillOptions as { color: string; fillMode: 'gradient' } & Record<string, unknown>,
          targetPaneIndex
        )
        series.push(fillSeries)

        const lineSeries = chart.addSeries(
          LineSeries,
          areaLineOptions as Record<string, unknown>,
          targetPaneIndex
        )
        series.push(lineSeries)
        plotSeries.set(plot.id, { kind: 'area', fillSeries, lineSeries })
        if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
          indicatorSeries = lineSeries
        }
        return
      }

      const lineSeries = chart.addSeries(
        LineSeries,
        lineOptions as Record<string, unknown>,
        targetPaneIndex
      )
      series.push(lineSeries)
      plotSeries.set(plot.id, { kind: 'line', series: lineSeries })
      if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
        indicatorSeries = lineSeries
      }
    }
  )
  if (plotSeriesStart > 0) {
    recordChartPerf('structure_build_plot_series_ms', performance.now() - plotSeriesStart)
  }

  const plotBars = new Map<string, AnySeriesApi>()
  const plotBarsStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  safeResult.plotBars.forEach((plot) => {
    const seriesApi = chart.addSeries(
      BarSeries,
      {
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    )
    series.push(seriesApi)
    plotBars.set(plot.id, seriesApi)
  })
  if (plotBarsStart > 0) {
    recordChartPerf('structure_build_plot_bars_ms', performance.now() - plotBarsStart)
  }

  const plotCandles = new Map<string, AnySeriesApi>()
  const plotCandlesStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  safeResult.plotCandles.forEach((plot) => {
    const seriesApi = chart.addSeries(
      CandlestickSeries,
      {
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    )
    series.push(seriesApi)
    plotCandles.set(plot.id, seriesApi)
  })
  if (plotCandlesStart > 0) {
    recordChartPerf('structure_build_plot_candles_ms', performance.now() - plotCandlesStart)
  }

  const fillSeries = new Map<string, AnySeriesApi>()
  const fillSeriesStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  fillBuildMeta.forEach(({ key, targetPaneIndex, options }) => {
    const seriesApi = chart.addCustomSeries(
      new FillBandView(),
      options,
      targetPaneIndex
    )
    series.push(seriesApi)
    fillSeries.set(key, seriesApi)
  })
  if (fillSeriesStart > 0) {
    recordChartPerf('structure_build_fills_ms', performance.now() - fillSeriesStart)
  }

  const result = {
    structure: {
      candleSeries,
      volumeSeries,
      indicatorSeries,
      indicatorPaneIndex,
      volumePaneIndex,
      plotSeries,
      plotBars,
      plotCandles,
      fillSeries,
      mainPaneObjectsPrimitive: null,
      indicatorPaneObjectsPrimitive: null,
      indicatorPaneObjectsSeries: null,
      tradeMarkersPrimitive: null,
      tradeMarkersSource: null,
      tradeMarkersVisible: false,
      tradeMarkersShowQuantity: false,
      hlinePriceLines: [],
      hlineSource: null,
      hlineVisible: false,
      hlineShowLabels: false,
      candleBarsSource: null,
      candleBarcolorsSource: null,
      candleShowIndicator: true,
      volumeBarsSource: null,
      plotSeriesDataRefs: new Map(),
      plotMarkerPrimitives: new Map(),
      fillSeriesDataRefs: new Map(),
      candleSeriesOptionsKey: null,
      volumeSeriesOptionsKey: null,
      plotSeriesOptionKeys: new Map(),
      plotBarsOptionKeys: new Map(),
      plotCandlesOptionKeys: new Map(),
      fillSeriesOptionKeys: new Map(),
      plotDefsSource: plotDefs,
      plotDefMapCache: plotDefMap,
      plotIndexByIdCache: plotIndexById,
      objectPaneSplitCache: null,
      objectInputCache: null,
      mainTimeGridPrimitive: null,
      indicatorTimeGridPrimitive: null,
      volumeTimeGridPrimitive: null,
      mainPriceGridPrimitive: null,
      indicatorPriceGridPrimitive: null,
      timeGridSource: null,
      mainPriceTicksSource: null,
      indicatorPriceTicksSource: null,
      plotBarsDataRefs: new Map(),
      plotCandlesDataRefs: new Map(),
    },
    series,
  }
  if (totalStart > 0) {
    recordChartPerf('structure_build_total_ms', performance.now() - totalStart)
  }
  return result
}
