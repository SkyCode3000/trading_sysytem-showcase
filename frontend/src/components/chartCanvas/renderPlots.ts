import type { LineData, UTCTimestamp, WhitespaceData } from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar, PlotStyle as PlotStyleOverride } from '../../store/appStore'
import {
  type FillBandData,
  type FillBandSeriesOptions,
  type HistogramBarData,
  type HistogramSeriesOptions,
} from './customSeries'
import { toLineWidth, withAlpha } from './helpers'
import { PlotMarkersPrimitive } from './markers'
import { recordChartPerf } from './perf'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import {
  lineVisibleForPlot,
  markerShapeForPlot,
  normalizePlotSeries,
  plotStyleFromLineStyle,
  resolveHistogramBarWidth,
  resolveLineStyle,
  resolveLineType,
  resolvePlotColor,
  resolvePlotTypeOverride,
} from './plotSeries'
import type { PriceGridPane, TimeGridPane } from './renderGridPrimitives'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'

type RenderPlotSeriesInput = {
  attachGridLines: (series: AnySeriesApi | null, pane: TimeGridPane) => void
  attachPriceGridLines: (
    series: AnySeriesApi | null,
    pane: PriceGridPane,
    prices?: number[],
  ) => void
  barIndexOffset?: number
  bars: OhlcvBar[]
  effectiveBarSpacing: number
  indicatorPriceTicks?: number[]
  mainPriceFormat: SeriesPriceFormat | null
  plotColorsMap: SafeResult['plotColors']
  plotDefs: SafeResult['plotDefinitions']
  plotIndexById: Map<string, number>
  plotStyles?: Record<string, PlotStyleOverride> | null
  plotValues: SafeResult['plots']
  precisionOverride: number | null
  scriptMetadata: ScriptMetadata | null
  showIndicator: boolean
  showPriceScaleLabels: boolean
  structure: ChartStructure
}

export function renderPlotSeries({
  attachGridLines,
  attachPriceGridLines,
  barIndexOffset,
  bars,
  effectiveBarSpacing,
  indicatorPriceTicks,
  mainPriceFormat,
  plotColorsMap,
  plotDefs,
  plotIndexById,
  plotStyles,
  plotValues,
  precisionOverride,
  scriptMetadata,
  showIndicator,
  showPriceScaleLabels,
  structure,
}: RenderPlotSeriesInput): AnySeriesApi | null {
  let indicatorSeries = structure.indicatorSeries

  plotDefs.forEach((plot, index) => {
    const plotStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const values = plotValues[plot.id]
    if (!values) return

    const seriesState = structure.plotSeries.get(plot.id)
    if (!seriesState) return

    const paletteIndex = plotIndexById.get(plot.id) ?? index
    const plotStyle = plotStyles?.[plot.id]
    const defaultColor = resolvePlotColor(plot, paletteIndex)
    const overrideColor =
      plotStyle?.color &&
      plotStyle.color.toLowerCase() !== defaultColor.toLowerCase()
    const colors = overrideColor ? undefined : plotColorsMap[plot.id]
    const resolvedColor = resolvePlotColor(plot, paletteIndex)
    const baseColor = plotStyle?.color ?? resolvedColor ?? defaultColor
    const opacity = Math.min(Math.max(plotStyle?.opacity ?? 100, 0), 100) / 100
    const color = withAlpha(baseColor, opacity)
    const effectivePlotType = resolvePlotTypeOverride(plot.plot_type, plotStyle?.seriesType)
    const lineStyle = plotStyleFromLineStyle(plotStyle?.lineStyle, plot.style)
    const lineWidth = plotStyle?.thickness ?? plot.linewidth
    const plotVisible = showIndicator && (plotStyle?.visible ?? true)
    const targetPaneIndex =
      plot.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
    const plotPriceFormat = resolvePlotPriceFormat(
      plot,
      targetPaneIndex,
      mainPriceFormat,
      precisionOverride
    )
    const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)
    const markerShape = markerShapeForPlot(effectivePlotType)
    const plotSeriesCache = structure.plotSeriesDataRefs.get(plot.id)
    const dataChanged =
      !plotSeriesCache ||
      plotSeriesCache.bars !== bars ||
      plotSeriesCache.values !== values ||
      plotSeriesCache.colors !== colors ||
      plotSeriesCache.plot !== plot ||
      plotSeriesCache.barIndexOffset !== (barIndexOffset ?? 0) ||
      plotSeriesCache.visible !== plotVisible ||
      plotSeriesCache.colorKey !== color ||
      plotSeriesCache.markerShape !== markerShape

    if (seriesState.kind === 'histogram') {
      const baseValue = plot.histbase ?? 0
      const barWidth = resolveHistogramBarWidth(
        effectivePlotType,
        lineWidth,
        effectiveBarSpacing
      )
      const histogramOptions = {
        color,
        baseValue,
        barWidth,
        priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
        lastValueVisible: plotVisible && showPriceScaleLabels,
        visible: plotVisible,
        ...plotPriceFormatOptions,
      } as HistogramSeriesOptions
      const histogramOptionsKey = optionKey(
        color,
        histogramOptions.baseValue,
        histogramOptions.barWidth,
        histogramOptions.priceLineVisible,
        histogramOptions.lastValueVisible,
        histogramOptions.visible,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.plotSeriesOptionKeys.get(plot.id) !== histogramOptionsKey) {
        seriesState.series.applyOptions(histogramOptions)
        structure.plotSeriesOptionKeys.set(plot.id, histogramOptionsKey)
      }
      if (dataChanged) {
        const t0 =
          typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : 0
        const data = normalizePlotSeries(
          plot,
          values,
          bars,
          paletteIndex,
          barIndexOffset ?? 0,
          colors
        ).data
        const histData: HistogramBarData[] = plotVisible
          ? data.map((point) =>
              point.value === undefined
                ? { time: point.time }
                : {
                    time: point.time,
                    value: point.value,
                    color: withAlpha(overrideColor ? baseColor : point.color ?? baseColor, opacity),
                  }
            )
          : []
        seriesState.series.setData(histData)
        if (t0 > 0) recordChartPerf('render_histogram_plot_ms', performance.now() - t0)
      }
      if (
        plotVisible &&
        structure.indicatorPaneIndex !== 0 &&
        targetPaneIndex === structure.indicatorPaneIndex &&
        !indicatorSeries
      ) {
        indicatorSeries = seriesState.series
      }
      if (plotVisible && indicatorSeries === seriesState.series) {
        attachGridLines(seriesState.series, 'indicator')
        attachPriceGridLines(seriesState.series, 'indicator', indicatorPriceTicks)
      }
      structure.plotSeriesDataRefs.set(plot.id, {
        bars,
        values,
        colors: colors ?? null,
        plot,
        visible: plotVisible,
        barIndexOffset: barIndexOffset ?? 0,
        colorKey: color,
        markerShape,
      })
      if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
      return
    }

    if (seriesState.kind === 'area') {
      const baseValue = plot.histbase ?? 0
      const areaFillOptions = {
        color,
        fillMode: 'gradient',
        visible: plotVisible,
        ...plotPriceFormatOptions,
      } as FillBandSeriesOptions
      const areaFillOptionsKey = optionKey(
        plot.id,
        'fill',
        color,
        areaFillOptions.visible,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.fillSeriesOptionKeys.get(plot.id) !== areaFillOptionsKey) {
        seriesState.fillSeries.applyOptions(areaFillOptions)
        structure.fillSeriesOptionKeys.set(plot.id, areaFillOptionsKey)
      }
      const areaLineOptions = {
        color,
        lineWidth: toLineWidth(lineWidth),
        lineStyle: resolveLineStyle(lineStyle),
        lineType: resolveLineType(effectivePlotType),
        priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
        lastValueVisible: plotVisible && showPriceScaleLabels,
        visible: plotVisible,
        ...plotPriceFormatOptions,
      }
      const areaLineOptionsKey = optionKey(
        plot.id,
        'line',
        color,
        areaLineOptions.lineWidth,
        areaLineOptions.lineStyle,
        areaLineOptions.lineType,
        areaLineOptions.priceLineVisible,
        areaLineOptions.lastValueVisible,
        areaLineOptions.visible,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.plotSeriesOptionKeys.get(plot.id) !== areaLineOptionsKey) {
        seriesState.lineSeries.applyOptions(areaLineOptions)
        structure.plotSeriesOptionKeys.set(plot.id, areaLineOptionsKey)
      }
      if (dataChanged) {
        const t0 =
          typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : 0
        const data = normalizePlotSeries(
          plot,
          values,
          bars,
          paletteIndex,
          barIndexOffset ?? 0,
          colors
        ).data
        const fillData: FillBandData[] = plotVisible
          ? data.map((point) =>
              point.value === undefined
                ? { time: point.time }
                : {
                    time: point.time,
                    upper: point.value,
                    lower: baseValue,
                  }
            )
          : []
        seriesState.fillSeries.setData(fillData)
        seriesState.lineSeries.setData(
          plotVisible
            ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
            : []
        )
        if (t0 > 0) recordChartPerf('render_area_plot_ms', performance.now() - t0)
      }
      if (
        plotVisible &&
        structure.indicatorPaneIndex !== 0 &&
        targetPaneIndex === structure.indicatorPaneIndex &&
        !indicatorSeries
      ) {
        indicatorSeries = seriesState.lineSeries
      }
      if (plotVisible && indicatorSeries === seriesState.lineSeries) {
        attachGridLines(seriesState.lineSeries, 'indicator')
        attachPriceGridLines(seriesState.lineSeries, 'indicator', indicatorPriceTicks)
      }
      structure.plotSeriesDataRefs.set(plot.id, {
        bars,
        values,
        colors: colors ?? null,
        plot,
        visible: plotVisible,
        barIndexOffset: barIndexOffset ?? 0,
        colorKey: color,
        markerShape,
      })
      if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
      return
    }

    const lineOptions = {
      color,
      lineWidth: toLineWidth(lineWidth),
      lineStyle: resolveLineStyle(lineStyle),
      lineType: resolveLineType(effectivePlotType),
      lineVisible: lineVisibleForPlot(effectivePlotType),
      priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
      lastValueVisible: plotVisible && showPriceScaleLabels,
      pointMarkersVisible: false,
      visible: plotVisible,
      ...plotPriceFormatOptions,
    }
    const lineOptionsKey = optionKey(
      color,
      lineOptions.lineWidth,
      lineOptions.lineStyle,
      lineOptions.lineType,
      lineOptions.lineVisible,
      lineOptions.priceLineVisible,
      lineOptions.lastValueVisible,
      lineOptions.pointMarkersVisible,
      lineOptions.visible,
      ...priceFormatKeyParts(plotPriceFormat)
    )
    if (structure.plotSeriesOptionKeys.get(plot.id) !== lineOptionsKey) {
      seriesState.series.applyOptions(lineOptions)
      structure.plotSeriesOptionKeys.set(plot.id, lineOptionsKey)
    }
    if (dataChanged) {
      const t0 =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : 0
      const data = normalizePlotSeries(
        plot,
        values,
        bars,
        paletteIndex,
        barIndexOffset ?? 0,
        colors
      ).data
      seriesState.series.setData(
        plotVisible
          ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
          : []
      )
      if (markerShape && plotVisible) {
        const markerSize = Math.max(4, Math.round(lineWidth * 2 + 2))
        const markers = data
          .filter((point): point is { time: UTCTimestamp; value: number; color?: string } =>
            point.value !== undefined
          )
          .map((point) => ({
            time: point.time,
            value: point.value,
            color: withAlpha(overrideColor ? baseColor : point.color ?? baseColor, opacity),
            shape: markerShape,
            size: markerSize,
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
      } else {
        const existingPrimitive = structure.plotMarkerPrimitives.get(plot.id)
        if (existingPrimitive) {
          seriesState.series.detachPrimitive(existingPrimitive)
          structure.plotMarkerPrimitives.delete(plot.id)
        }
      }
      if (t0 > 0) recordChartPerf('render_line_plot_ms', performance.now() - t0)
    }
    if (
      plotVisible &&
      structure.indicatorPaneIndex !== 0 &&
      targetPaneIndex === structure.indicatorPaneIndex &&
      !indicatorSeries
    ) {
      indicatorSeries = seriesState.series
    }
    if (plotVisible && indicatorSeries === seriesState.series) {
      attachGridLines(seriesState.series, 'indicator')
      attachPriceGridLines(seriesState.series, 'indicator', indicatorPriceTicks)
    }
    structure.plotSeriesDataRefs.set(plot.id, {
      bars,
      values,
      colors: colors ?? null,
      plot,
      visible: plotVisible,
      barIndexOffset: barIndexOffset ?? 0,
      colorKey: color,
      markerShape,
    })
    if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
  })

  return indicatorSeries
}
