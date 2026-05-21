import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar, PlotStyle as PlotStyleOverride } from '../../store/appStore'
import type { SeriesPriceFormat } from './priceFormat'
import { buildRenderPlotContext } from './renderPlotContext'
import {
  renderAreaPlot,
  renderHistogramPlot,
  renderLinePlot,
} from './renderPlotSeriesBranches'
import type { PriceGridPane, TimeGridPane } from './renderGridPrimitives'
import type { ChartRenderAttachments } from './renderTypes'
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
  attachments: ChartRenderAttachments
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
  attachments,
}: RenderPlotSeriesInput): AnySeriesApi | null {
  let indicatorSeries = structure.indicatorSeries

  plotDefs.forEach((plot, index) => {
    const plotStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const context = buildRenderPlotContext({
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
    })
    if (!context) return

    if (context.seriesState.kind === 'histogram') {
      indicatorSeries = renderHistogramPlot({
        attachGridLines,
        attachPriceGridLines,
        bars,
        context,
        effectiveBarSpacing,
        indicatorPriceTicks,
        indicatorSeries,
        plot,
        plotStart,
        seriesState: context.seriesState,
        showPriceScaleLabels,
        structure,
        attachments,
      })
      return
    }

    if (context.seriesState.kind === 'area') {
      indicatorSeries = renderAreaPlot({
        attachGridLines,
        attachPriceGridLines,
        bars,
        context,
        effectiveBarSpacing,
        indicatorPriceTicks,
        indicatorSeries,
        plot,
        plotStart,
        seriesState: context.seriesState,
        showPriceScaleLabels,
        structure,
        attachments,
      })
      return
    }

    indicatorSeries = renderLinePlot({
      attachGridLines,
      attachPriceGridLines,
      bars,
      context,
      effectiveBarSpacing,
      indicatorPriceTicks,
      indicatorSeries,
      plot,
      plotStart,
      seriesState: context.seriesState,
      showPriceScaleLabels,
      structure,
      attachments,
    })
  })

  return indicatorSeries
}
