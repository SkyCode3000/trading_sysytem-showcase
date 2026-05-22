import type { LineData, UTCTimestamp, WhitespaceData } from 'lightweight-charts'
import { type FillBandData, type FillBandSeriesOptions } from './customSeries'
import { toLineWidth, withAlpha } from './helpers'
import { recordChartPerf } from './perf'
import { resolveLineStyle, resolveLineType } from './plotSeries'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { AnySeriesApi } from './seriesTypes'
import type { PlotSeriesState } from './structureTypes'
import {
  applyPlotPointOpacity,
  attachIndicatorGrid,
  finishPlotBranch,
  normalizeVisiblePlotSeries,
  plotAutoscaleOptions,
  updateIndicatorSeries,
  type RenderBranchInput,
} from './renderPlotBranchShared'
import type { PlotPoint } from './plotSeriesData'

type AreaSeriesState = Extract<PlotSeriesState, { kind: 'area' }>

const TV_AREA_FILL_OPACITY_MULTIPLIER = 0.45

export const buildAreaFillData = (
  data: PlotPoint[],
  baseValue: number,
  visible: boolean
): FillBandData[] =>
  visible
    ? data.map((point) =>
        point.value === undefined
          ? { time: point.time }
          : {
              time: point.time,
              upper: point.value,
              lower: baseValue,
              color: point.color
                ? withAlpha(point.color, TV_AREA_FILL_OPACITY_MULTIPLIER)
                : undefined,
            }
      )
    : []

export const renderAreaPlot = ({
  attachGridLines,
  attachPriceGridLines,
  attachments,
  bars,
  context,
  indicatorPriceTicks,
  indicatorSeries,
  plot,
  plotStart,
  seriesState,
  structure,
}: RenderBranchInput<AreaSeriesState>): AnySeriesApi | null => {
  const baseValue = plot.histbase ?? 0
  const areaFillOptions = {
    color: context.color,
    fillMode: 'gradient',
    visible: context.plotVisible,
    ...plotAutoscaleOptions(context),
    ...context.plotPriceFormatOptions,
  } as FillBandSeriesOptions
  const areaFillOptionsKey = optionKey(
    plot.id,
    'fill',
    context.color,
    areaFillOptions.visible,
    context.affectsPriceScale,
    ...priceFormatKeyParts(context.plotPriceFormat)
  )
  if (structure.fillSeriesOptionKeys.get(plot.id) !== areaFillOptionsKey) {
    seriesState.fillSeries.applyOptions(areaFillOptions)
    structure.fillSeriesOptionKeys.set(plot.id, areaFillOptionsKey)
  }
  const areaLineOptions = {
    color: context.color,
    lineWidth: toLineWidth(context.lineWidth),
    lineStyle: resolveLineStyle(context.lineStyle),
    lineType: resolveLineType(context.effectivePlotType),
    priceLineVisible: context.priceLineVisible,
    lastValueVisible: context.plotVisible && context.priceScaleVisible,
    visible: context.plotVisible,
    ...plotAutoscaleOptions(context),
    ...context.plotPriceFormatOptions,
  }
  const areaLineOptionsKey = optionKey(
    plot.id,
    'line',
    context.color,
    areaLineOptions.lineWidth,
    areaLineOptions.lineStyle,
    areaLineOptions.lineType,
    areaLineOptions.priceLineVisible,
    areaLineOptions.lastValueVisible,
    areaLineOptions.visible,
    context.affectsPriceScale,
    ...priceFormatKeyParts(context.plotPriceFormat)
  )
  if (structure.plotSeriesOptionKeys.get(plot.id) !== areaLineOptionsKey) {
    seriesState.lineSeries.applyOptions(areaLineOptions)
    structure.plotSeriesOptionKeys.set(plot.id, areaLineOptionsKey)
  }
  if (context.dataChanged) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = normalizeVisiblePlotSeries(plot, bars, context)
    const styledData = applyPlotPointOpacity(data, context.opacity)
    const fillData = buildAreaFillData(styledData, baseValue, context.plotVisible)
    seriesState.fillSeries.setData(fillData)
    seriesState.lineSeries.setData(
      context.plotVisible
        ? (styledData as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
        : []
    )
    if (t0 > 0) recordChartPerf('render_area_plot_ms', performance.now() - t0)
  }

  const nextIndicatorSeries = updateIndicatorSeries(
    structure,
    context,
    indicatorSeries,
    seriesState.lineSeries
  )
  attachIndicatorGrid({
    attachGridLines,
    attachPriceGridLines,
    candidate: seriesState.lineSeries,
    context,
    indicatorPriceTicks,
    indicatorSeries: nextIndicatorSeries,
  })
  finishPlotBranch(structure, plot, bars, context, plotStart, attachments, seriesState.lineSeries)
  return nextIndicatorSeries
}
