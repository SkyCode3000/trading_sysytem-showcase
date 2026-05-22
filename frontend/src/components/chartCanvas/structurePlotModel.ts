import type { ScriptMetadata } from '../../lib/api'
import type { PlotStyle as PlotStyleOverride } from '../../store/appStore'
import { TV_THEME } from '../../chart/theme'
import { withAlpha, toLineWidth } from './helpers'
import type { HistogramSeriesOptions } from './customSeries'
import {
  isAreaPlot,
  isHistogramPlot,
  lineVisibleForPlot,
  plotStyleFromLineStyle,
  resolveHistogramBarWidth,
  resolveLineStyle,
  resolveLineType,
  resolvePlotColor,
  resolvePlotTypeOverride,
} from './plotSeries'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import type { SafeResult } from './safeResult'
import { isPlotPaneDisplayEnabled } from './renderPlotContext'

export type PlotSeriesBuildMeta = {
  plot: SafeResult['plotDefinitions'][number]
  effectivePlotType: ReturnType<typeof resolvePlotTypeOverride>
  targetPaneIndex: number
  histogramOptions: HistogramSeriesOptions | null
  areaFillOptions: ({ color: string; fillMode: 'gradient' } & Record<string, unknown>) | null
  areaLineOptions: Record<string, unknown> | null
  lineOptions: Record<string, unknown> | null
}

export type FillSeriesBuildMeta = {
  key: string
  targetPaneIndex: number
  options: Record<string, unknown>
}

export const resolveFillReferencePlot = (
  plot1: SafeResult['plotDefinitions'][number] | undefined,
  plot2: SafeResult['plotDefinitions'][number] | undefined
) => plot1 ?? plot2 ?? null

export const resolveFillTargetPaneIndex = (
  referencePlot: SafeResult['plotDefinitions'][number] | null,
  scriptMetadata: ScriptMetadata | null,
  indicatorPaneIndex: number
): number =>
  referencePlot
    ? referencePlot.force_overlay || scriptMetadata?.overlay
      ? 0
      : indicatorPaneIndex
    : scriptMetadata?.overlay
      ? 0
      : indicatorPaneIndex

export const buildPlotSeriesMeta = ({
  plotDefs,
  plotStyles,
  scriptMetadata,
  indicatorPaneIndex,
  mainPriceFormat,
  effectiveBarSpacing,
}: {
  plotDefs: SafeResult['plotDefinitions']
  plotStyles?: Record<string, PlotStyleOverride> | null
  scriptMetadata: ScriptMetadata | null
  indicatorPaneIndex: number
  mainPriceFormat: SeriesPriceFormat | null
  effectiveBarSpacing: number
}): PlotSeriesBuildMeta[] =>
  plotDefs.map((plot, index) => {
    const plotStyle = plotStyles?.[plot.id]
    const effectivePlotType = resolvePlotTypeOverride(plot.plot_type, plotStyle?.seriesType)
    const baseColor = resolvePlotColor(plot, index)
    const opacity = Math.min(Math.max(plotStyle?.opacity ?? 100, 0), 100) / 100
    const color = withAlpha(plotStyle?.color ?? baseColor, opacity)
    const lineWidth = plotStyle?.thickness ?? plot.linewidth
    const lineStyle = plotStyleFromLineStyle(plotStyle?.lineStyle, plot.style)
    const targetPaneIndex = plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
    const plotPriceFormat = resolvePlotPriceFormat(plot, targetPaneIndex, mainPriceFormat)
    const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)
    const resolvedLineWidth = toLineWidth(lineWidth)
    const resolvedLineStyle = resolveLineStyle(lineStyle)
    const resolvedLineType = resolveLineType(effectivePlotType)
    const resolvedLineVisible = lineVisibleForPlot(effectivePlotType, plot.join)
    const histogramOptions = isHistogramPlot(effectivePlotType)
      ? ({
          color,
          baseValue: plot.histbase ?? 0,
          barWidth: resolveHistogramBarWidth(
            effectivePlotType,
            lineWidth,
            effectiveBarSpacing
          ),
          ...plotPriceFormatOptions,
        } as HistogramSeriesOptions)
      : null
    const areaFillOptions = isAreaPlot(effectivePlotType)
      ? { color, fillMode: 'gradient' as const, ...plotPriceFormatOptions }
      : null
    const areaLineOptions = isAreaPlot(effectivePlotType)
      ? {
          color,
          lineWidth: resolvedLineWidth,
          lineStyle: resolvedLineStyle,
          lineType: resolvedLineType,
          ...plotPriceFormatOptions,
        }
      : null
    const lineOptions =
      !isHistogramPlot(effectivePlotType) && !isAreaPlot(effectivePlotType)
        ? {
            color,
            lineWidth: resolvedLineWidth,
            lineStyle: resolvedLineStyle,
            lineType: resolvedLineType,
            lineVisible: resolvedLineVisible,
            pointMarkersVisible: false,
            ...plotPriceFormatOptions,
          }
        : null
    return {
      plot,
      effectivePlotType,
      targetPaneIndex,
      histogramOptions,
      areaFillOptions,
      areaLineOptions,
      lineOptions,
    }
  })

export const buildFillSeriesMeta = ({
  fills,
  hlineDefMap,
  plotDefMap,
  scriptMetadata,
  indicatorPaneIndex,
  mainPriceFormat,
}: {
  fills: SafeResult['fills']
  hlineDefMap: Map<string, SafeResult['hlines'][number]>
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  scriptMetadata: ScriptMetadata | null
  indicatorPaneIndex: number
  mainPriceFormat: SeriesPriceFormat | null
}): FillSeriesBuildMeta[] =>
  fills
    .map((fill) => {
      if (!isPlotPaneDisplayEnabled(fill.display)) return null
      const plot1 = plotDefMap.get(fill.plot1_id)
      const plot2 = plotDefMap.get(fill.plot2_id)
      const hline1 = hlineDefMap.get(fill.plot1_id)
      const hline2 = hlineDefMap.get(fill.plot2_id)
      const hasSecondSource = plotDefMap.has(fill.plot2_id) || hlineDefMap.has(fill.plot2_id)
      if ((!plot1 && !hline1) || !hasSecondSource) return null
      const isHlineToHlineFill = !plot1 && !plot2 && !!hline1 && !!hline2
      const isGradientFill = Boolean(fill.top_values || fill.bottom_values || fill.top_colors || fill.bottom_colors)
      const referencePlot = resolveFillReferencePlot(plot1, plot2)
      const targetPaneIndex = resolveFillTargetPaneIndex(
        referencePlot,
        scriptMetadata,
        indicatorPaneIndex
      )
      const fillPriceFormat = referencePlot
        ? resolvePlotPriceFormat(referencePlot, targetPaneIndex, mainPriceFormat)
        : targetPaneIndex === 0
          ? mainPriceFormat
          : null
      const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
      return {
        key: `${fill.plot1_id}:${fill.plot2_id}:${fill.title ?? ''}`,
        targetPaneIndex,
        options: {
          color: TV_THEME.text,
          fillMode: isGradientFill ? 'gradient' : 'solid',
          extendToPaneEdges: isHlineToHlineFill,
          ...fillPriceFormatOptions,
        } as Record<string, unknown>,
      }
    })
    .filter((entry): entry is FillSeriesBuildMeta => entry !== null)
