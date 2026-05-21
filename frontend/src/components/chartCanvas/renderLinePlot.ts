import type { LineData, UTCTimestamp, WhitespaceData } from 'lightweight-charts'
import { colorFromRgba, toLineWidth, withAlpha } from './helpers'
import { PlotMarkersPrimitive } from './markers'
import { recordChartPerf } from './perf'
import {
  isPlotArrowPlot,
  markerVerticalPlacementForPlot,
  type PlotPoint,
} from './plotSeriesData'
import {
  lineVisibleForPlot,
  plotCharTextForShape,
  resolveLineStyle,
  resolveLineType,
  type PlotMarkerShape,
} from './plotSeries'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { AnySeriesApi } from './seriesTypes'
import type { PlotSeriesState } from './structureTypes'
import type { RenderPlotContext } from './renderPlotContext'
import {
  attachIndicatorGrid,
  finishPlotBranch,
  normalizeVisiblePlotSeries,
  updateIndicatorSeries,
  type PlotDef,
  type RenderBranchInput,
} from './renderPlotBranchShared'
import type { OhlcvBar } from '../../store/appStore'

type LineSeriesState = Extract<PlotSeriesState, { kind: 'line' }>

const markerShapeForPoint = (
  plot: PlotDef,
  fallbackShape: PlotMarkerShape,
  point: PlotPoint
): PlotMarkerShape => {
  if (isPlotArrowPlot(plot) && point.sourceValue !== undefined) {
    return point.sourceValue < 0 ? 'arrowDown' : 'arrowUp'
  }
  return fallbackShape
}

const markerTextForPlot = (plot: PlotDef): string | undefined => {
  const charText = plotCharTextForShape(plot.shape)
  return charText ?? (plot.text && plot.text.trim() ? plot.text : undefined)
}

const syncPlotMarkers = ({
  bars,
  context,
  plot,
  seriesState,
  structure,
}: {
  bars: OhlcvBar[]
  context: RenderPlotContext
  plot: PlotDef
  seriesState: LineSeriesState
  structure: { plotMarkerPrimitives: Map<string, PlotMarkersPrimitive> }
}) => {
  if (!context.markerShape || !context.plotVisible) {
    const existingPrimitive = structure.plotMarkerPrimitives.get(plot.id)
    if (existingPrimitive) {
      seriesState.series.detachPrimitive(existingPrimitive)
      structure.plotMarkerPrimitives.delete(plot.id)
    }
    return
  }

  const data = normalizeVisiblePlotSeries(plot, bars, context)
  const markerVerticalPlacement = markerVerticalPlacementForPlot(plot, context.markerSize)
  const plotCharText = plotCharTextForShape(plot.shape)
  const markerText = markerTextForPlot(plot)
  const markerTextColor = markerText && !plotCharText
    ? colorFromRgba(plot.textcolor, context.opacity)
    : undefined
  const markers = data
    .filter((point): point is PlotPoint & { time: UTCTimestamp; value: number } =>
      point.value !== undefined
    )
    .map((point) => ({
      time: point.time,
      value: point.value,
      color: withAlpha(
        context.overrideColor ? context.baseColor : point.color ?? context.baseColor,
        context.opacity
      ),
      shape: markerShapeForPoint(plot, context.markerShape!, point),
      size: context.markerSize,
      text: markerText,
      textColor: markerTextColor,
      verticalAnchor: markerVerticalPlacement.anchor,
      verticalOffsetPx: markerVerticalPlacement.offsetPx,
    }))
  const existingPrimitive = structure.plotMarkerPrimitives.get(plot.id)
  if (markers.length > 0) {
    if (existingPrimitive) {
      existingPrimitive.setMarkers(markers)
    } else {
      const primitive = new PlotMarkersPrimitive(markers)
      seriesState.series.attachPrimitive(primitive)
      structure.plotMarkerPrimitives.set(plot.id, primitive)
    }
  } else if (existingPrimitive) {
    seriesState.series.detachPrimitive(existingPrimitive)
    structure.plotMarkerPrimitives.delete(plot.id)
  }
}

export const renderLinePlot = ({
  attachGridLines,
  attachPriceGridLines,
  bars,
  context,
  indicatorPriceTicks,
  indicatorSeries,
  plot,
  plotStart,
  seriesState,
  showPriceScaleLabels,
  structure,
}: RenderBranchInput<LineSeriesState>): AnySeriesApi | null => {
  const lineOptions = {
    color: context.color,
    lineWidth: toLineWidth(context.lineWidth),
    lineStyle: resolveLineStyle(context.lineStyle),
    lineType: resolveLineType(context.effectivePlotType),
    lineVisible: lineVisibleForPlot(context.effectivePlotType),
    priceLineVisible: context.priceLineVisible,
    lastValueVisible: context.plotVisible && showPriceScaleLabels,
    pointMarkersVisible: false,
    visible: context.plotVisible,
    ...context.plotPriceFormatOptions,
  }
  const lineOptionsKey = optionKey(
    context.color,
    lineOptions.lineWidth,
    lineOptions.lineStyle,
    lineOptions.lineType,
    lineOptions.lineVisible,
    lineOptions.priceLineVisible,
    lineOptions.lastValueVisible,
    lineOptions.pointMarkersVisible,
    lineOptions.visible,
    ...priceFormatKeyParts(context.plotPriceFormat)
  )
  if (structure.plotSeriesOptionKeys.get(plot.id) !== lineOptionsKey) {
    seriesState.series.applyOptions(lineOptions)
    structure.plotSeriesOptionKeys.set(plot.id, lineOptionsKey)
  }
  if (context.dataChanged) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = normalizeVisiblePlotSeries(plot, bars, context)
    seriesState.series.setData(
      context.plotVisible && lineOptions.lineVisible
        ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
        : []
    )
    syncPlotMarkers({ bars, context, plot, seriesState, structure })
    if (t0 > 0) recordChartPerf('render_line_plot_ms', performance.now() - t0)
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
  finishPlotBranch(structure, plot, bars, context, plotStart)
  return nextIndicatorSeries
}
