import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'
import {
  createBarAndCandlePlotSeries,
  createFillSeries,
  createPlotSeries,
} from './structureExtraSeries'
import { createBaseChartSeries } from './structureBaseSeries'
import { shouldBuildOverlayPlotsBehindCandles } from './structureLayering'
import { setupChartStructurePanes } from './structurePanes'
import type {
  BuildChartStructureInput,
  BuildChartStructureResult,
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
  const { indicatorPaneIndex, volumePaneIndex } = setupChartStructurePanes({
    chart,
    paneProportions,
    scriptMetadata,
    showVolume,
  })

  const plotDefs = safeResult.plotDefinitions || []
  const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
  const plotIndexById = new Map(plotDefs.map((plot, index) => [plot.id, index]))
  const series: AnySeriesApi[] = []
  const createPlots = () =>
    createPlotSeries({
      chart,
      effectiveBarSpacing,
      indicatorPaneIndex,
      mainPriceFormat,
      plotDefMap,
      plotDefs,
      plotStyles,
      scriptMetadata,
      series,
    })
  const createBase = () =>
    createBaseChartSeries({
      chart,
      series,
      volumePaneIndex,
    })
  const overlayPlotsBehindCandles = shouldBuildOverlayPlotsBehindCandles(
    scriptMetadata,
    safeResult.pineVersion
  )
  const fillSeries = createFillSeries({
    chart,
    indicatorPaneIndex,
    mainPriceFormat,
    plotDefMap,
    safeResult,
    scriptMetadata,
    series,
  })
  const builtSeries = overlayPlotsBehindCandles
    ? { ...createPlots(), ...createBase() }
    : { ...createBase(), ...createPlots() }
  const { candleSeries, volumeSeries, indicatorSeries, plotSeries } = builtSeries
  const { plotBars, plotCandles } = createBarAndCandlePlotSeries({
    chart,
    indicatorPaneIndex,
    safeResult,
    scriptMetadata,
    series,
  })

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
      indicatorPaneObjectsPrimitiveSeries: null,
      indicatorPaneObjectsSeries: null,
      tradeMarkersPrimitive: null,
      tradeMarkersSource: null,
      tradeMarkersBarsSource: null,
      tradeMarkersBarIndexOffset: 0,
      tradeMarkersResultBarIndexOffset: null,
      tradeMarkersResultBarsContextLength: null,
      tradeMarkersVisible: false,
      tradeMarkersShowQuantity: false,
      xRayMarkersPrimitive: null,
      xRayMarkersSourceKey: null,
      botTradeMarkersPrimitive: null,
      botTradeMarkersSourceKey: null,
      botOrderLevelsPrimitive: null,
      botOrderPriceLines: [],
      botOrderLevelsSourceKey: null,
      sessionDividerPrimitive: null,
      sessionDividerSource: null,
      hlinePriceLines: [],
      hlineSeries: null,
      hlineCarrierSeries: null,
      hlineCarrierBarsSource: null,
      hlineCarrierPricesKey: null,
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
      mainTimeGridSeries: null,
      indicatorTimeGridSeries: null,
      volumeTimeGridSeries: null,
      mainPriceGridPrimitive: null,
      indicatorPriceGridPrimitive: null,
      mainPriceGridSeries: null,
      indicatorPriceGridSeries: null,
      timeGridSource: null,
      mainTimeGridSource: null,
      indicatorTimeGridSource: null,
      volumeTimeGridSource: null,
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
