import type { LineData, UTCTimestamp, WhitespaceData } from 'lightweight-charts'
import { FALLBACK_PALETTE } from '../../chart/theme'
import { colorFromRgba, toLineWidth, withAlpha } from './helpers'
import { PlotMarkersPrimitive } from './markers'
import { recordChartPerf } from './perf'
import {
  canUseCandleHostForMarkerPlot,
  isPlotArrowPlot,
  markerVerticalPlacementForPlot,
  type PlotPoint,
} from './plotSeriesData'
import {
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
  applyPlotPointOpacity,
  attachIndicatorGrid,
  finishPlotBranch,
  normalizeVisiblePlotSeries,
  plotAutoscaleOptions,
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
  canUseCandleHost,
  lineVisible,
  markerShape,
  targetPaneIndex,
}: {
  canUseCandleHost: boolean
  lineVisible: boolean
  markerShape: PlotMarkerShape | null
  targetPaneIndex: number
}): boolean =>
  canUseCandleHost && !lineVisible && targetPaneIndex === 0 && Boolean(markerShape)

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

const DEFAULT_PLOT_ARROW_MIN_HEIGHT = 5
const DEFAULT_PLOT_ARROW_MAX_HEIGHT = 100

const numericPlotArrowHeight = (height: number | null | undefined): number | null =>
  typeof height === 'number' && Number.isFinite(height) && height > 0
    ? height
    : null

export const resolvePlotArrowMarkerSize = (
  plot: PlotDef,
  point: PlotPoint,
  maxMagnitude: number,
  fallbackSize: number
): number => {
  if (!isPlotArrowPlot(plot) || point.sourceValue === undefined) return fallbackSize

  const minHeight = numericPlotArrowHeight(plot.minheight) ?? DEFAULT_PLOT_ARROW_MIN_HEIGHT
  const maxHeight = Math.max(
    minHeight,
    numericPlotArrowHeight(plot.maxheight) ?? DEFAULT_PLOT_ARROW_MAX_HEIGHT
  )
  if (!Number.isFinite(maxMagnitude) || maxMagnitude <= 0) {
    return Math.round(minHeight)
  }
  const ratio = Math.min(Math.abs(point.sourceValue) / maxMagnitude, 1)
  return Math.round(minHeight + (maxHeight - minHeight) * ratio)
}

const plotArrowVerticalOffsetPx = (plot: PlotDef, point: PlotPoint, size: number): number | null => {
  if (!isPlotArrowPlot(plot) || point.sourceValue === undefined || point.sourceValue === 0) {
    return null
  }
  return point.sourceValue > 0 ? Math.round(size / 2) : -Math.round(size / 2)
}

const markerTextForPlot = (plot: PlotDef): string | undefined => {
  const charText = plotCharTextForShape(plot.shape)
  return charText ?? (plot.text && plot.text.trim() ? plot.text : undefined)
}

export const markerLabelTextForPlot = (plot: PlotDef): string | undefined =>
  plotCharTextForShape(plot.shape) && plot.text && plot.text.trim()
    ? plot.text
    : undefined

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
  const markerLabelText = markerLabelTextForPlot(plot)
  const markerTextColor = (markerLabelText || (markerText && !plotCharText))
    ? resolvePlotMarkerTextColor(plot.textcolor, context.opacity)
    : undefined
  const arrowMaxMagnitude = isPlotArrowPlot(plot)
    ? data.reduce(
        (max, point) =>
          Math.max(max, Math.abs(point.sourceValue ?? 0)),
        0
      )
    : 0
  const markers = data
    .filter((point): point is PlotPoint & { time: UTCTimestamp; value: number } =>
      point.value !== undefined
    )
    .map((point) => {
      const size = resolvePlotArrowMarkerSize(
        plot,
        point,
        arrowMaxMagnitude,
        context.markerSize
      )
      return {
        time: point.time,
        value: point.value,
        color: withAlpha(
          context.overrideColor ? context.baseColor : point.color ?? context.baseColor,
          context.opacity
        ),
        shape: markerShapeForPoint(plot, context.markerShape!, point),
        size,
        text: markerText,
        labelText: markerLabelText,
        textColor: markerTextColor,
        verticalAnchor: markerVerticalPlacement.anchor,
        verticalOffsetPx:
          plotArrowVerticalOffsetPx(plot, point, size) ?? markerVerticalPlacement.offsetPx,
      }
    })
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
  attachments,
  bars,
  context,
  indicatorPriceTicks,
  indicatorSeries,
  plot,
  plotStart,
  seriesState,
  structure,
}: RenderBranchInput<LineSeriesState>): AnySeriesApi | null => {
  const lineOptions = {
    color: context.color,
    lineWidth: toLineWidth(context.lineWidth),
    lineStyle: resolveLineStyle(context.lineStyle),
    lineType: resolveLineType(context.effectivePlotType),
    lineVisible: context.lineVisible,
    priceLineVisible: context.priceLineVisible,
    lastValueVisible: context.plotVisible && context.priceScaleVisible,
    pointMarkersVisible: false,
    visible: context.plotVisible,
    ...plotAutoscaleOptions(context),
    ...context.plotPriceFormatOptions,
  }
  // Marker-only plots on the main pane can use candles for coordinates,
  // which avoids a hidden carrier series stretching the visible price scale.
  const hideMarkerCarrierData = shouldUseCandleMarkerHost({
    canUseCandleHost: canUseCandleHostForMarkerPlot(plot),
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
    context.affectsPriceScale,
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
    const lineData = applyPlotPointOpacity(data, context.opacity)
    seriesState.series.setData(
      context.plotVisible && !hideMarkerCarrierData
        ? (lineData as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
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
  finishPlotBranch(structure, plot, bars, context, plotStart, attachments, seriesState.series)
  return nextIndicatorSeries
}
