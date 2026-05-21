import type { LineData, UTCTimestamp, WhitespaceData } from 'lightweight-charts'
import { FALLBACK_PALETTE } from '../../chart/theme'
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
import type { PlotMarkerAttachment, PlotSeriesState } from './structureTypes'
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

const markerHostSeriesForPlot = (
  hideCarrierData: boolean,
  seriesState: LineSeriesState,
  structure: { candleSeries: AnySeriesApi }
): AnySeriesApi => {
  if (hideCarrierData) {
    return structure.candleSeries
  }
  return seriesState.series
}

export const shouldUseCandleMarkerHost = ({
  lineVisible,
  markerShape,
  targetPaneIndex,
}: {
  lineVisible: boolean
  markerShape: PlotMarkerShape | null
  targetPaneIndex: number
}): boolean => !lineVisible && targetPaneIndex === 0 && Boolean(markerShape)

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

export const resolvePlotMarkerTextColor = (
  textcolor: number | null | undefined,
  opacity: number
): string => colorFromRgba(textcolor, opacity) ?? withAlpha(FALLBACK_PALETTE[0], opacity)

const syncPlotMarkers = ({
  bars,
  context,
  plot,
  markerSeries,
  structure,
}: {
  bars: OhlcvBar[]
  context: RenderPlotContext
  plot: PlotDef
  markerSeries: AnySeriesApi
  structure: {
    plotMarkerPrimitives: Map<string, PlotMarkerAttachment>
  }
}) => {
  if (!context.markerShape || !context.plotVisible) {
    const existing = structure.plotMarkerPrimitives.get(plot.id)
    if (existing) {
      existing.series.detachPrimitive(existing.primitive)
      structure.plotMarkerPrimitives.delete(plot.id)
    }
    return
  }

  const data = normalizeVisiblePlotSeries(plot, bars, context)
  const markerVerticalPlacement = markerVerticalPlacementForPlot(plot, context.markerSize)
  const plotCharText = plotCharTextForShape(plot.shape)
  const markerText = markerTextForPlot(plot)
  const markerTextColor = markerText && !plotCharText
    ? resolvePlotMarkerTextColor(plot.textcolor, context.opacity)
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
  const existing = structure.plotMarkerPrimitives.get(plot.id)
  if (markers.length > 0) {
    if (existing && existing.series === markerSeries) {
      existing.primitive.setMarkers(markers)
    } else {
      if (existing) {
        existing.series.detachPrimitive(existing.primitive)
      }
      const primitive = new PlotMarkersPrimitive(markers)
      markerSeries.attachPrimitive(primitive)
      structure.plotMarkerPrimitives.set(plot.id, { series: markerSeries, primitive })
    }
  } else if (existing) {
    existing.series.detachPrimitive(existing.primitive)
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
  // Marker-only plots on the main pane can use candles for coordinates,
  // which avoids a hidden carrier series stretching the visible price scale.
  const hideMarkerCarrierData = shouldUseCandleMarkerHost({
    lineVisible: lineOptions.lineVisible,
    markerShape: context.markerShape,
    targetPaneIndex: context.targetPaneIndex,
  })
  const markerSeries = markerHostSeriesForPlot(hideMarkerCarrierData, seriesState, structure)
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
      context.plotVisible && !hideMarkerCarrierData
        ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
        : []
    )
    syncPlotMarkers({ bars, context, markerSeries, plot, structure })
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
