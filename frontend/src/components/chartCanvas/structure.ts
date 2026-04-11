import {
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import { resolvePaneStretch } from './panes'
import {
  isAreaPlot,
  isHistogramPlot,
} from './plotSeries'
import {
  FillBandView,
  HistogramBarsView,
  type HistogramSeriesOptions,
} from './customSeries'
import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'
import {
  buildFillSeriesMeta,
  buildPlotSeriesMeta,
} from './structurePlotModel'
import type {
  BuildChartStructureInput,
  BuildChartStructureResult,
  PlotSeriesState,
} from './structureTypes'

export type { ChartStructure, PlotSeriesState } from './structureTypes'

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
  const plotBuildMeta = buildPlotSeriesMeta({
    plotDefs,
    plotStyles,
    scriptMetadata,
    indicatorPaneIndex,
    mainPriceFormat,
    effectiveBarSpacing,
  })
  const fillBuildMeta = buildFillSeriesMeta({
    fills: safeResult.fills,
    plotDefMap,
    scriptMetadata,
    indicatorPaneIndex,
    mainPriceFormat,
  })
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
