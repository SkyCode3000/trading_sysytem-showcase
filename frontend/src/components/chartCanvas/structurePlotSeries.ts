import { LineSeries, type IChartApi } from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import type { PlotStyle as PlotStyleOverride } from '../../store/appStore'
import {
  FillBandView,
  HistogramBarsView,
  type HistogramSeriesOptions,
} from './customSeries'
import { recordChartPerf } from './perf'
import { isAreaPlot, isHistogramPlot } from './plotSeries'
import type { SeriesPriceFormat } from './priceFormat'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import { buildPlotSeriesMeta } from './structurePlotModel'
import type { PlotSeriesState } from './structureTypes'
import { isPlotPaneDisplayEnabled } from './renderPlotContext'

export const shouldUsePlotAsInitialIndicatorSeries = (
  plot: SafeResult['plotDefinitions'][number],
  targetPaneIndex: number,
  indicatorPaneIndex: number,
  currentIndicatorSeries: AnySeriesApi | null
): boolean =>
  indicatorPaneIndex !== 0 &&
  targetPaneIndex === indicatorPaneIndex &&
  !currentIndicatorSeries &&
  isPlotPaneDisplayEnabled(plot.display)

export const createPlotSeries = ({
  chart,
  effectiveBarSpacing,
  indicatorPaneIndex,
  mainPriceFormat,
  plotDefMap,
  plotDefs,
  plotStyles,
  scriptMetadata,
  series,
}: {
  chart: IChartApi
  effectiveBarSpacing: number
  indicatorPaneIndex: number
  mainPriceFormat: SeriesPriceFormat | null
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  plotDefs: SafeResult['plotDefinitions']
  plotStyles?: Record<string, PlotStyleOverride> | null
  scriptMetadata: ScriptMetadata | null
  series: AnySeriesApi[]
}) => {
  const plotSeries = new Map<string, PlotSeriesState>()
  const plotBuildMeta = buildPlotSeriesMeta({
    plotDefs,
    plotStyles,
    scriptMetadata,
    indicatorPaneIndex,
    mainPriceFormat,
    effectiveBarSpacing,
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
      plotDefMap.set(plot.id, plot)

      if (isHistogramPlot(effectivePlotType)) {
        const seriesApi = chart.addCustomSeries(
          new HistogramBarsView(),
          histogramOptions as HistogramSeriesOptions,
          targetPaneIndex
        )
        series.push(seriesApi)
        plotSeries.set(plot.id, { kind: 'histogram', series: seriesApi })
        if (
          shouldUsePlotAsInitialIndicatorSeries(
            plot,
            targetPaneIndex,
            indicatorPaneIndex,
            indicatorSeries
          )
        ) {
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
        if (
          shouldUsePlotAsInitialIndicatorSeries(
            plot,
            targetPaneIndex,
            indicatorPaneIndex,
            indicatorSeries
          )
        ) {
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
      if (
        shouldUsePlotAsInitialIndicatorSeries(
          plot,
          targetPaneIndex,
          indicatorPaneIndex,
          indicatorSeries
        )
      ) {
        indicatorSeries = lineSeries
      }
    }
  )
  if (plotSeriesStart > 0) {
    recordChartPerf('structure_build_plot_series_ms', performance.now() - plotSeriesStart)
  }

  return { indicatorSeries, plotSeries }
}
