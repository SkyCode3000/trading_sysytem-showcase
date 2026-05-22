import type { OhlcvBar } from '../../store/appStore'
import { recordChartPerf } from './perf'
import { resolveLineStyle } from './plotSeries'
import { latestTrackPriceValue, normalizePlotSeries } from './plotSeriesData'
import type { PlotPoint } from './plotSeriesData'
import type { PriceGridPane, TimeGridPane } from './renderGridPrimitives'
import type { ChartRenderAttachments } from './renderTypes'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure, PlotSeriesState } from './structureTypes'
import { rememberPlotSeriesData, type RenderPlotContext } from './renderPlotContext'
import { toLineWidth, withAlpha } from './helpers'

export type PlotDef = SafeResult['plotDefinitions'][number]

const IGNORE_AUTOSCALE_PROVIDER = () => null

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
  attachments: ChartRenderAttachments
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

export const applyPlotPointOpacity = (
  data: PlotPoint[],
  opacity: number
): PlotPoint[] => {
  if (opacity >= 1) return data
  return data.map((point) =>
    point.color
      ? { ...point, color: withAlpha(point.color, opacity) }
      : point
    )
}

export const autoscaleOptionsForPriceScale = (affectsPriceScale: boolean) => ({
  autoscaleInfoProvider: affectsPriceScale ? undefined : IGNORE_AUTOSCALE_PROVIDER,
})

export const plotAutoscaleOptions = (context: RenderPlotContext) =>
  autoscaleOptionsForPriceScale(context.affectsPriceScale)

export const finishPlotBranch = (
  structure: ChartStructure,
  plot: PlotDef,
  bars: OhlcvBar[],
  context: RenderPlotContext,
  plotStart: number,
  attachments: ChartRenderAttachments,
  priceLineSeries: AnySeriesApi
) => {
  if (
    context.plotVisible &&
    context.priceScaleVisible &&
    plot.trackprice &&
    (context.plotStyle?.priceLine ?? true)
  ) {
    const value = latestTrackPriceValue(context.values, plot.show_last ?? undefined)
    if (value !== null) {
      const line = priceLineSeries.createPriceLine({
        price: value,
        color: context.color,
        lineWidth: toLineWidth(context.lineWidth),
        lineStyle: resolveLineStyle(context.lineStyle),
        axisLabelVisible: true,
        title: showPriceLineTitle(context, plot) ? plot.title : '',
      })
      attachments.priceLines.push({ series: priceLineSeries, line })
    }
  }
  rememberPlotSeriesData(structure, plot, bars, context)
  if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
}

const showPriceLineTitle = (context: RenderPlotContext, plot: PlotDef): boolean =>
  context.priceScaleVisible && Boolean(plot.title && plot.title.trim())
