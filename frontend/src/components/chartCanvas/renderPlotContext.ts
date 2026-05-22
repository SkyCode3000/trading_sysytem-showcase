import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar, PlotStyle as PlotStyleOverride } from '../../store/appStore'
import { withAlpha } from './helpers'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import {
  lineVisibleForPlot,
  markerShapeForPlot,
  markerSizeForPlot,
  plotStyleFromLineStyle,
  resolvePlotColor,
  resolvePlotTypeOverride,
  type PlotMarkerShape,
} from './plotSeries'
import type { SafeResult } from './safeResult'
import type { ChartStructure, PlotSeriesState } from './structureTypes'

interface BuildRenderPlotContextInput {
  barIndexOffset?: number
  bars: OhlcvBar[]
  index: number
  mainPriceFormat: SeriesPriceFormat | null
  plot: SafeResult['plotDefinitions'][number]
  plotColorsMap: SafeResult['plotColors']
  plotIndexById: Map<string, number>
  plotStyles?: Record<string, PlotStyleOverride> | null
  plotValues: SafeResult['plots']
  precisionOverride: number | null
  scriptMetadata: ScriptMetadata | null
  showIndicator: boolean
  showPriceScaleLabels: boolean
  structure: ChartStructure
}

export type RenderPlotContext = {
  affectsPriceScale: boolean
  barIndexOffsetValue: number
  baseColor: string
  color: string
  colors?: (number | null)[]
  dataChanged: boolean
  effectivePlotType: SafeResult['plotDefinitions'][number]['plot_type']
  lineStyle: SafeResult['plotDefinitions'][number]['style']
  lineVisible: boolean
  lineWidth: number
  markerShape: PlotMarkerShape | null
  markerSize: number
  opacity: number
  overrideColor: boolean
  paletteIndex: number
  plotPriceFormat: ReturnType<typeof resolvePlotPriceFormat>
  plotPriceFormatOptions: ReturnType<typeof buildPriceFormatOptions>
  plotStyle?: PlotStyleOverride
  plotVisible: boolean
  priceScaleVisible: boolean
  priceLineVisible: boolean
  seriesState: PlotSeriesState
  targetPaneIndex: number
  values: (number | null)[]
}

export const isPlotPaneDisplayEnabled = (
  display: SafeResult['plotDefinitions'][number]['display']
): boolean => {
  if (display === null || display === undefined) return true
  if (display === 0) return false
  if (display === 1) return true
  return display > 0 && (display & 16) !== 0
}

export const isPlotPriceScaleDisplayEnabled = (
  display: SafeResult['plotDefinitions'][number]['display']
): boolean => {
  if (display === null || display === undefined) return true
  if (display === 0) return false
  if (display === 1) return true
  return display > 0 && (display & 2) !== 0
}

type MainPriceScaleFitInput = {
  bars: OhlcvBar[]
  targetPaneIndex: number
  values: (number | null)[]
}

const finiteValues = (values: Array<number | null | undefined>) =>
  values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))

export const plotFitsMainPriceScale = ({
  bars,
  targetPaneIndex,
  values,
}: MainPriceScaleFitInput): boolean => {
  if (targetPaneIndex !== 0) return true

  const prices = finiteValues(
    bars.flatMap((bar) => [bar.open, bar.high, bar.low, bar.close])
  )
  const plotValues = finiteValues(values)
  if (prices.length === 0 || plotValues.length === 0) return true

  const priceMin = Math.min(...prices)
  const priceMax = Math.max(...prices)
  const plotMin = Math.min(...plotValues)
  const plotMax = Math.max(...plotValues)
  if (!Number.isFinite(priceMin) || !Number.isFinite(priceMax)) return true
  if (!Number.isFinite(plotMin) || !Number.isFinite(plotMax)) return true

  const priceMid = (priceMin + priceMax) / 2
  const priceSpan = Math.max(priceMax - priceMin, Math.abs(priceMid) * 0.001)
  const padding = Math.max(priceSpan * 2, Math.abs(priceMid) * 0.1)
  return plotMax >= priceMin - padding && plotMin <= priceMax + padding
}

export const buildRenderPlotContext = ({
  barIndexOffset,
  bars,
  index,
  mainPriceFormat,
  plot,
  plotColorsMap,
  plotIndexById,
  plotStyles,
  plotValues,
  precisionOverride,
  scriptMetadata,
  showIndicator,
  showPriceScaleLabels,
  structure,
}: BuildRenderPlotContextInput): RenderPlotContext | null => {
  const values = plotValues[plot.id]
  if (!values) return null

  const seriesState = structure.plotSeries.get(plot.id)
  if (!seriesState) return null

  const paletteIndex = plotIndexById.get(plot.id) ?? index
  const plotStyle = plotStyles?.[plot.id]
  const defaultColor = resolvePlotColor(plot, paletteIndex)
  const overrideColor = Boolean(
    plotStyle?.color && plotStyle.color.toLowerCase() !== defaultColor.toLowerCase()
  )
  const colors = overrideColor ? undefined : plotColorsMap[plot.id]
  const baseColor = plotStyle?.color ?? defaultColor
  const opacity = Math.min(Math.max(plotStyle?.opacity ?? 100, 0), 100) / 100
  const color = withAlpha(baseColor, opacity)
  const effectivePlotType = resolvePlotTypeOverride(plot.plot_type, plotStyle?.seriesType)
  const lineStyle = plotStyleFromLineStyle(plotStyle?.lineStyle, plot.style)
  const lineWidth = plotStyle?.thickness ?? plot.linewidth
  const lineVisible = lineVisibleForPlot(effectivePlotType, plot.join)
  const markerSize = markerSizeForPlot(plot.size, lineWidth)
  const plotVisible =
    showIndicator && isPlotPaneDisplayEnabled(plot.display) && (plotStyle?.visible ?? true)
  const targetPaneIndex =
    plot.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
  const affectsPriceScale = plotFitsMainPriceScale({
    bars,
    targetPaneIndex,
    values,
  })
  const priceScaleVisible =
    showPriceScaleLabels && isPlotPriceScaleDisplayEnabled(plot.display) && affectsPriceScale
  const plotPriceFormat = resolvePlotPriceFormat(
    plot,
    targetPaneIndex,
    mainPriceFormat,
    precisionOverride
  )
  const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)
  const markerShape = markerShapeForPlot(effectivePlotType, plot.shape)
  const barIndexOffsetValue = barIndexOffset ?? 0
  const plotSeriesCache = structure.plotSeriesDataRefs.get(plot.id)
  const dataChanged =
    !plotSeriesCache ||
    plotSeriesCache.bars !== bars ||
    plotSeriesCache.values !== values ||
    plotSeriesCache.colors !== colors ||
    plotSeriesCache.plot !== plot ||
    plotSeriesCache.barIndexOffset !== barIndexOffsetValue ||
    plotSeriesCache.visible !== plotVisible ||
    plotSeriesCache.colorKey !== color ||
    plotSeriesCache.lineVisible !== lineVisible ||
    plotSeriesCache.markerShape !== markerShape ||
    plotSeriesCache.markerSize !== markerSize

  return {
    affectsPriceScale,
    barIndexOffsetValue,
    baseColor,
    color,
    colors,
    dataChanged,
    effectivePlotType,
    lineStyle,
    lineVisible,
    lineWidth,
    markerShape,
    markerSize,
    opacity,
    overrideColor,
    paletteIndex,
    plotPriceFormat,
    plotPriceFormatOptions,
    plotStyle,
    plotVisible,
    priceScaleVisible,
    priceLineVisible:
      plotVisible &&
      priceScaleVisible &&
      !plot.trackprice &&
      (plotStyle?.priceLine ?? false),
    seriesState,
    targetPaneIndex,
    values,
  }
}

export const rememberPlotSeriesData = (
  structure: ChartStructure,
  plot: SafeResult['plotDefinitions'][number],
  bars: OhlcvBar[],
  context: RenderPlotContext
) => {
  structure.plotSeriesDataRefs.set(plot.id, {
    bars,
    values: context.values,
    colors: context.colors ?? null,
    plot,
    visible: context.plotVisible,
    barIndexOffset: context.barIndexOffsetValue,
    colorKey: context.color,
    lineVisible: context.lineVisible,
    markerShape: context.markerShape,
    markerSize: context.markerSize,
  })
}
