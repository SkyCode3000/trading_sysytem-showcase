import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'
import {
  createBarAndCandlePlotSeries,
  createFillSeries,
  createPlotSeries,
} from './structureExtraSeries'
import { createBaseChartSeries } from './structureBaseSeries'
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

  const series: AnySeriesApi[] = []
  const { candleSeries, volumeSeries } = createBaseChartSeries({
    chart,
    series,
    volumePaneIndex,
  })

  const plotDefs = safeResult.plotDefinitions || []
  const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
  const plotIndexById = new Map(plotDefs.map((plot, index) => [plot.id, index]))
  const { indicatorSeries, plotSeries } = createPlotSeries({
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
  const { plotBars, plotCandles } = createBarAndCandlePlotSeries({
    chart,
    safeResult,
    series,
  })
  const fillSeries = createFillSeries({
    chart,
    indicatorPaneIndex,
    mainPriceFormat,
    plotDefMap,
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
      indicatorPaneObjectsSeries: null,
      tradeMarkersPrimitive: null,
      tradeMarkersSource: null,
      tradeMarkersVisible: false,
      tradeMarkersShowQuantity: false,
      xRayMarkersPrimitive: null,
      xRayMarkersSourceKey: null,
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
