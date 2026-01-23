import {
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
} from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import { TV_THEME } from '../../chart/theme'
import { resolvePaneStretch, type PaneProportions } from './panes'
import {
  isAreaPlot,
  isHistogramPlot,
  lineVisibleForPlot,
  plotStyleFromLineStyle,
  resolvePlotTypeOverride,
  resolvePlotColor,
  resolveHistogramBarWidth,
  resolveLineStyle,
  resolveLineType,
} from './plotSeries'
import { toLineWidth, withAlpha } from './helpers'
import {
  FillBandView,
  HistogramBarsView,
  type HistogramSeriesOptions,
} from './customSeries'
import type { SafeResult } from './safeResult'
import type { PlotStyle as PlotStyleOverride } from '../../store/appStore'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'

export type PlotSeriesState =
  | { kind: 'histogram'; series: ISeriesApi<any, any, any> }
  | {
      kind: 'area'
      fillSeries: ISeriesApi<any, any, any>
      lineSeries: ISeriesApi<any, any, any>
    }
  | { kind: 'line'; series: ISeriesApi<any, any, any> }

export type ChartStructure = {
  candleSeries: ISeriesApi<any, any, any>
  volumeSeries: ISeriesApi<any, any, any> | null
  indicatorSeries: ISeriesApi<any, any, any> | null
  indicatorPaneIndex: number
  volumePaneIndex: number | null
  plotSeries: Map<string, PlotSeriesState>
  plotBars: Map<string, ISeriesApi<any, any, any>>
  plotCandles: Map<string, ISeriesApi<any, any, any>>
  fillSeries: Map<string, ISeriesApi<any, any, any>>
}

type BuildChartStructureInput = {
  chart: IChartApi
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showVolume: boolean
  paneProportions?: PaneProportions
  effectiveBarSpacing: number
  mainPriceFormat: SeriesPriceFormat | null
  plotStyles?: Record<string, PlotStyleOverride> | null
}

type BuildChartStructureResult = {
  structure: ChartStructure
  series: ISeriesApi<any, any, any>[]
}

export const buildChartStructure = ({
  chart,
  safeResult,
  scriptMetadata,
  showVolume,
  paneProportions,
  effectiveBarSpacing,
  mainPriceFormat,
  plotStyles,
}: BuildChartStructureInput): BuildChartStructureResult => {
  const mainPane = chart.panes()[0]
  const hasIndicatorPane = Boolean(scriptMetadata && !scriptMetadata.overlay)
  const hasVolumePane = showVolume
  const { mainStretch, indicatorStretch } = resolvePaneStretch(
    paneProportions,
    hasIndicatorPane,
    hasVolumePane
  )
  mainPane.setStretchFactor(mainStretch)

  let indicatorPaneIndex = 0
  if (hasIndicatorPane) {
    const indicatorPane = chart.addPane()
    indicatorPane.setStretchFactor(indicatorStretch)
    indicatorPaneIndex = indicatorPane.paneIndex()
  }

  let volumePaneIndex: number | null = null
  if (hasVolumePane) {
    const volumePane = chart.addPane()
    volumePane.setStretchFactor(1)
    volumePaneIndex = volumePane.paneIndex()
  }

  const series: ISeriesApi<any, any, any>[] = []

  const candleSeries = chart.addSeries(
    CandlestickSeries,
    {
      upColor: TV_THEME.up,
      downColor: TV_THEME.down,
      wickUpColor: TV_THEME.up,
      wickDownColor: TV_THEME.down,
      borderUpColor: TV_THEME.up,
      borderDownColor: TV_THEME.down,
    },
    0
  )
  series.push(candleSeries)

  let volumeSeries: ISeriesApi<any, any, any> | null = null
  if (volumePaneIndex !== null) {
    volumeSeries = chart.addSeries(
      HistogramSeries,
      {
        priceScaleId: 'volume',
        base: 0,
        priceLineVisible: false,
        lastValueVisible: false,
      },
      volumePaneIndex
    )
    series.push(volumeSeries)
  }

  const plotSeries = new Map<string, PlotSeriesState>()
  const plotDefs = safeResult.plotDefinitions || []
  let indicatorSeries: ISeriesApi<any, any, any> | null = null

  plotDefs.forEach((plot, index) => {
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

    if (isHistogramPlot(effectivePlotType)) {
      const barWidth = resolveHistogramBarWidth(
        effectivePlotType,
        lineWidth,
        effectiveBarSpacing
      )
      const seriesApi = chart.addCustomSeries(
        new HistogramBarsView(),
        {
          color,
          baseValue: plot.histbase ?? 0,
          barWidth,
          ...plotPriceFormatOptions,
        } as HistogramSeriesOptions,
        targetPaneIndex
      )
      series.push(seriesApi)
      plotSeries.set(plot.id, { kind: 'histogram', series: seriesApi })
      if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
        indicatorSeries = seriesApi
      }
      return
    }

    if (isAreaPlot(effectivePlotType)) {
      const fillSeries = chart.addCustomSeries(
        new FillBandView(),
        { color, fillMode: 'gradient', ...plotPriceFormatOptions },
        targetPaneIndex
      )
      series.push(fillSeries)

      const lineSeries = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth: toLineWidth(lineWidth),
          lineStyle: resolveLineStyle(lineStyle),
          lineType: resolveLineType(effectivePlotType),
          ...plotPriceFormatOptions,
        },
        targetPaneIndex
      )
      series.push(lineSeries)
      plotSeries.set(plot.id, { kind: 'area', fillSeries, lineSeries })
      if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
        indicatorSeries = lineSeries
      }
      return
    }

    const lineSeries = chart.addSeries(
      LineSeries,
      {
        color,
        lineWidth: toLineWidth(lineWidth),
        lineStyle: resolveLineStyle(lineStyle),
        lineType: resolveLineType(effectivePlotType),
        lineVisible: lineVisibleForPlot(effectivePlotType),
        pointMarkersVisible: false,
        ...plotPriceFormatOptions,
      },
      targetPaneIndex
    )
    series.push(lineSeries)
    plotSeries.set(plot.id, { kind: 'line', series: lineSeries })
    if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
      indicatorSeries = lineSeries
    }
  })

  const plotBars = new Map<string, ISeriesApi<any, any, any>>()
  safeResult.plotBars.forEach((plot) => {
    const seriesApi = chart.addSeries(
      BarSeries,
      {
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    )
    series.push(seriesApi)
    plotBars.set(plot.id, seriesApi)
  })

  const plotCandles = new Map<string, ISeriesApi<any, any, any>>()
  safeResult.plotCandles.forEach((plot) => {
    const seriesApi = chart.addSeries(
      CandlestickSeries,
      {
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    )
    series.push(seriesApi)
    plotCandles.set(plot.id, seriesApi)
  })

  const fillSeries = new Map<string, ISeriesApi<any, any, any>>()
  const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
  safeResult.fills.forEach((fill) => {
    const plot1 = plotDefMap.get(fill.plot1_id)
    if (!plot1) return
    const targetPaneIndex = plot1.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
    const fillPriceFormat = resolvePlotPriceFormat(plot1, targetPaneIndex, mainPriceFormat)
    const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
    const seriesApi = chart.addCustomSeries(
      new FillBandView(),
      { color: TV_THEME.text, fillMode: 'solid', ...fillPriceFormatOptions },
      targetPaneIndex
    )
    series.push(seriesApi)
    fillSeries.set(`${fill.plot1_id}:${fill.plot2_id}`, seriesApi)
  })

  return {
    structure: {
      candleSeries,
      volumeSeries,
      indicatorSeries,
      indicatorPaneIndex,
      volumePaneIndex,
      plotSeries,
      plotBars,
      plotCandles,
      fillSeries,
    },
    series,
  }
}
