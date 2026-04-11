import type { OhlcvBar } from '../../store/appStore'
import { recordChartPerf } from './perf'
import { normalizePlotSeries } from './plotSeries'
import type { PriceGridPane, TimeGridPane } from './renderGridPrimitives'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure, PlotSeriesState } from './structureTypes'
import { rememberPlotSeriesData, type RenderPlotContext } from './renderPlotContext'

export type PlotDef = SafeResult['plotDefinitions'][number]

export type RenderBranchInput<TSeriesState extends PlotSeriesState> = {
  attachGridLines: (series: AnySeriesApi | null, pane: TimeGridPane) => void
  attachPriceGridLines: (
    series: AnySeriesApi | null,
    pane: PriceGridPane,
    prices?: number[],
  ) => void
  bars: OhlcvBar[]
  context: RenderPlotContext
  effectiveBarSpacing: number
  indicatorPriceTicks?: number[]
  indicatorSeries: AnySeriesApi | null
  plot: PlotDef
  plotStart: number
  seriesState: TSeriesState
  showPriceScaleLabels: boolean
  structure: ChartStructure
}

export const updateIndicatorSeries = (
  structure: ChartStructure,
  context: RenderPlotContext,
  indicatorSeries: AnySeriesApi | null,
  candidate: AnySeriesApi
) => {
  if (
    context.plotVisible &&
    structure.indicatorPaneIndex !== 0 &&
    context.targetPaneIndex === structure.indicatorPaneIndex &&
    !indicatorSeries
  ) {
    return candidate
  }
  return indicatorSeries
}

export const attachIndicatorGrid = ({
  attachGridLines,
  attachPriceGridLines,
  candidate,
  context,
  indicatorPriceTicks,
  indicatorSeries,
}: {
  attachGridLines: (series: AnySeriesApi | null, pane: TimeGridPane) => void
  attachPriceGridLines: (
    series: AnySeriesApi | null,
    pane: PriceGridPane,
    prices?: number[],
  ) => void
  candidate: AnySeriesApi
  context: RenderPlotContext
  indicatorPriceTicks?: number[]
  indicatorSeries: AnySeriesApi | null
}) => {
  if (context.plotVisible && indicatorSeries === candidate) {
    attachGridLines(candidate, 'indicator')
    attachPriceGridLines(candidate, 'indicator', indicatorPriceTicks)
  }
}

export const normalizeVisiblePlotSeries = (
  plot: PlotDef,
  bars: OhlcvBar[],
  context: RenderPlotContext
) =>
  normalizePlotSeries(
    plot,
    context.values,
    bars,
    context.paletteIndex,
    context.barIndexOffsetValue,
    context.colors
  ).data

export const finishPlotBranch = (
  structure: ChartStructure,
  plot: PlotDef,
  bars: OhlcvBar[],
  context: RenderPlotContext,
  plotStart: number
) => {
  rememberPlotSeriesData(structure, plot, bars, context)
  if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
}
