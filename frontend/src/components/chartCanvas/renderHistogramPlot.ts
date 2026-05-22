import { type HistogramBarData, type HistogramSeriesOptions } from './customSeries'
import { withAlpha } from './helpers'
import { recordChartPerf } from './perf'
import { resolveHistogramBarWidth } from './plotSeries'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { AnySeriesApi } from './seriesTypes'
import type { PlotSeriesState } from './structureTypes'
import {
  attachIndicatorGrid,
  finishPlotBranch,
  normalizeVisiblePlotSeries,
  plotAutoscaleOptions,
  updateIndicatorSeries,
  type RenderBranchInput,
} from './renderPlotBranchShared'

type HistogramSeriesState = Extract<PlotSeriesState, { kind: 'histogram' }>

export const renderHistogramPlot = ({
  attachGridLines,
  attachPriceGridLines,
  attachments,
  bars,
  context,
  effectiveBarSpacing,
  indicatorPriceTicks,
  indicatorSeries,
  plot,
  plotStart,
  seriesState,
  structure,
}: RenderBranchInput<HistogramSeriesState>): AnySeriesApi | null => {
  const baseValue = plot.histbase ?? 0
  const barWidth = resolveHistogramBarWidth(
    context.effectivePlotType,
    context.lineWidth,
    effectiveBarSpacing
  )
  const histogramOptions = {
    color: context.color,
    baseValue,
    barWidth,
    priceLineVisible: context.priceLineVisible,
    lastValueVisible: context.plotVisible && context.priceScaleVisible,
    visible: context.plotVisible,
    ...plotAutoscaleOptions(context),
    ...context.plotPriceFormatOptions,
  } as HistogramSeriesOptions
  const histogramOptionsKey = optionKey(
    context.color,
    histogramOptions.baseValue,
    histogramOptions.barWidth,
    histogramOptions.priceLineVisible,
    histogramOptions.lastValueVisible,
    histogramOptions.visible,
    context.affectsPriceScale,
    ...priceFormatKeyParts(context.plotPriceFormat)
  )
  if (structure.plotSeriesOptionKeys.get(plot.id) !== histogramOptionsKey) {
    seriesState.series.applyOptions(histogramOptions)
    structure.plotSeriesOptionKeys.set(plot.id, histogramOptionsKey)
  }
  if (context.dataChanged) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = normalizeVisiblePlotSeries(plot, bars, context)
    const histData: HistogramBarData[] = context.plotVisible
      ? data.map((point) =>
          point.value === undefined
            ? { time: point.time }
            : {
                time: point.time,
                value: point.value,
                color: withAlpha(
                  context.overrideColor ? context.baseColor : point.color ?? context.baseColor,
                  context.opacity
                ),
              }
        )
      : []
    seriesState.series.setData(histData)
    if (t0 > 0) recordChartPerf('render_histogram_plot_ms', performance.now() - t0)
  }

  const nextIndicatorSeries = updateIndicatorSeries(
    structure,
    context,
    indicatorSeries,
    seriesState.series
  )
  attachIndicatorGrid({
    attachGridLines,
    attachPriceGridLines,
    candidate: seriesState.series,
    context,
    indicatorPriceTicks,
    indicatorSeries: nextIndicatorSeries,
  })
  finishPlotBranch(structure, plot, bars, context, plotStart, attachments, seriesState.series)
  return nextIndicatorSeries
}
