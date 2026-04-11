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
    const resolvedLineVisible = lineVisibleForPlot(effectivePlotType)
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
  plotDefMap,
  scriptMetadata,
  indicatorPaneIndex,
  mainPriceFormat,
}: {
  fills: SafeResult['fills']
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  scriptMetadata: ScriptMetadata | null
  indicatorPaneIndex: number
  mainPriceFormat: SeriesPriceFormat | null
}): FillSeriesBuildMeta[] =>
  fills
    .map((fill) => {
      const plot1 = plotDefMap.get(fill.plot1_id)
      if (!plot1) return null
      const targetPaneIndex = plot1.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
      const fillPriceFormat = resolvePlotPriceFormat(plot1, targetPaneIndex, mainPriceFormat)
      const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
      return {
        key: `${fill.plot1_id}:${fill.plot2_id}`,
        targetPaneIndex,
        options: { color: TV_THEME.text, fillMode: 'solid', ...fillPriceFormatOptions } as Record<string, unknown>,
      }
    })
    .filter((entry): entry is FillSeriesBuildMeta => entry !== null)
