import type { IChartApi } from 'lightweight-charts'
import type { ChartRenderRefs } from './renderCycleTypes'

export const clearChartCycle = (
  chart: IChartApi,
  {
    seriesRef,
    markersRef,
    primitivesRef,
    structureRef,
    priceLinesRef,
  }: ChartRenderRefs
) => {
  const currentStructure = structureRef.current
  if (currentStructure) {
    if (currentStructure.mainTimeGridPrimitive) {
      const series = currentStructure.mainTimeGridSeries ?? currentStructure.candleSeries
      series.detachPrimitive(currentStructure.mainTimeGridPrimitive)
      currentStructure.mainTimeGridPrimitive = null
    }
    currentStructure.mainTimeGridSeries = null
    if (currentStructure.mainPriceGridPrimitive) {
      const series = currentStructure.mainPriceGridSeries ?? currentStructure.candleSeries
      series.detachPrimitive(currentStructure.mainPriceGridPrimitive)
      currentStructure.mainPriceGridPrimitive = null
    }
    currentStructure.mainPriceGridSeries = null
    if (currentStructure.indicatorTimeGridPrimitive) {
      const series = currentStructure.indicatorTimeGridSeries ?? currentStructure.indicatorSeries
      series?.detachPrimitive(currentStructure.indicatorTimeGridPrimitive)
      currentStructure.indicatorTimeGridPrimitive = null
    }
    currentStructure.indicatorTimeGridSeries = null
    if (currentStructure.indicatorPriceGridPrimitive) {
      const series = currentStructure.indicatorPriceGridSeries ?? currentStructure.indicatorSeries
      series?.detachPrimitive(currentStructure.indicatorPriceGridPrimitive)
      currentStructure.indicatorPriceGridPrimitive = null
    }
    currentStructure.indicatorPriceGridSeries = null
    if (currentStructure.volumeSeries && currentStructure.volumeTimeGridPrimitive) {
      const series = currentStructure.volumeTimeGridSeries ?? currentStructure.volumeSeries
      series.detachPrimitive(currentStructure.volumeTimeGridPrimitive)
      currentStructure.volumeTimeGridPrimitive = null
    }
    currentStructure.volumeTimeGridSeries = null
    currentStructure.timeGridSource = null
    currentStructure.mainTimeGridSource = null
    currentStructure.indicatorTimeGridSource = null
    currentStructure.volumeTimeGridSource = null
    currentStructure.mainPriceTicksSource = null
    currentStructure.indicatorPriceTicksSource = null
    currentStructure.hlinePriceLines.forEach(({ series, line }) => {
      series.removePriceLine(line)
    })
    currentStructure.hlinePriceLines = []
    currentStructure.hlineSeries = null
    currentStructure.hlineCarrierSeries = null
    currentStructure.hlineCarrierBarsSource = null
    currentStructure.hlineCarrierPricesKey = null
    currentStructure.hlineSource = null
    currentStructure.plotMarkerPrimitives.forEach(({ series, primitive }) => {
      series.detachPrimitive(primitive)
    })
    currentStructure.plotMarkerPrimitives.clear()
    currentStructure.plotSeriesDataRefs.clear()
    if (currentStructure.tradeMarkersPrimitive) {
      currentStructure.candleSeries.detachPrimitive(currentStructure.tradeMarkersPrimitive)
      currentStructure.tradeMarkersPrimitive = null
    }
    currentStructure.tradeMarkersSource = null
    currentStructure.tradeMarkersBarsSource = null
    currentStructure.tradeMarkersBarIndexOffset = 0
    currentStructure.tradeMarkersVisible = false
    currentStructure.tradeMarkersShowQuantity = false
    if (currentStructure.xRayMarkersPrimitive) {
      currentStructure.xRayMarkersPrimitive.detach()
      currentStructure.xRayMarkersPrimitive = null
    }
    currentStructure.xRayMarkersSourceKey = null
    if (currentStructure.botTradeMarkersPrimitive) {
      currentStructure.botTradeMarkersPrimitive.detach()
      currentStructure.botTradeMarkersPrimitive = null
    }
    currentStructure.botTradeMarkersSourceKey = null
    if (currentStructure.botOrderLevelsPrimitive) {
      currentStructure.candleSeries.detachPrimitive(currentStructure.botOrderLevelsPrimitive)
      currentStructure.botOrderLevelsPrimitive = null
    }
    currentStructure.botOrderPriceLines.forEach(({ series, line }) => {
      series.removePriceLine(line)
    })
    currentStructure.botOrderPriceLines = []
    currentStructure.botOrderLevelsSourceKey = null
    if (currentStructure.sessionDividerPrimitive) {
      currentStructure.candleSeries.detachPrimitive(currentStructure.sessionDividerPrimitive)
      currentStructure.sessionDividerPrimitive = null
    }
    currentStructure.sessionDividerSource = null
    if (currentStructure.indicatorPaneObjectsPrimitive) {
      const series =
        currentStructure.indicatorPaneObjectsPrimitiveSeries ??
        currentStructure.indicatorPaneObjectsSeries ??
        currentStructure.indicatorSeries
      series?.detachPrimitive(currentStructure.indicatorPaneObjectsPrimitive)
      currentStructure.indicatorPaneObjectsPrimitive = null
      currentStructure.indicatorPaneObjectsPrimitiveSeries = null
    }
    if (currentStructure.mainPaneObjectsPrimitive) {
      currentStructure.candleSeries.detachPrimitive(currentStructure.mainPaneObjectsPrimitive)
      currentStructure.mainPaneObjectsPrimitive = null
    }
  }

  primitivesRef.current.forEach(({ series, primitive }) => {
    series.detachPrimitive(primitive)
  })
  primitivesRef.current = []

  markersRef.current = null

  priceLinesRef.current.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  priceLinesRef.current = []

  seriesRef.current.forEach((series) => chart.removeSeries(series))
  seriesRef.current = []

  const panes = chart.panes()
  for (let index = panes.length - 1; index >= 1; index -= 1) {
    chart.removePane(index)
  }
}
