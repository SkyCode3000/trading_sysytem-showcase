import type { OhlcvBar } from '../../store/appStore'
import {
  buildBarPlotData,
  buildCandlePlotData,
} from './plotSeries'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import {
  isPlotPaneDisplayEnabled,
  isPlotPriceScaleDisplayEnabled,
  plotFitsMainPriceScale,
} from './renderPlotContext'
import { autoscaleOptionsForPriceScale } from './renderPlotBranchShared'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { SafeResult } from './safeResult'
import type { ChartStructure } from './structure'
import type { AnySeriesApi } from './seriesTypes'
import type { AttachGridLines, AttachPriceGridLines } from './renderBaseSeries'

type RenderBarAndCandlePlotsInput = {
  attachGridLines: AttachGridLines
  attachPriceGridLines: AttachPriceGridLines
  barIndexOffset?: number
  bars: OhlcvBar[]
  indicatorPriceTicks?: number[]
  indicatorSeries: AnySeriesApi | null
  mainPriceFormat: SeriesPriceFormat | null
  precisionOverride: number | null
  safeResult: SafeResult
  scriptMetadata: { overlay?: boolean | null } | null
  showIndicator: boolean
  showPriceScaleLabels: boolean
  structure: ChartStructure
}

const targetPaneIndexForOhlcPlot = (
  plot: { force_overlay?: boolean | null },
  scriptMetadata: { overlay?: boolean | null } | null,
  indicatorPaneIndex: number
): number => (plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex)

const ohlcPlotValues = (plot: {
  close: (number | null)[]
  high: (number | null)[]
  low: (number | null)[]
  open: (number | null)[]
}) => [...plot.open, ...plot.high, ...plot.low, ...plot.close]

export const shouldUseOhlcPlotAsIndicatorSeries = (
  plotVisible: boolean,
  targetPaneIndex: number,
  indicatorPaneIndex: number,
  currentIndicatorSeries: AnySeriesApi | null
): boolean =>
  plotVisible &&
  indicatorPaneIndex !== 0 &&
  targetPaneIndex === indicatorPaneIndex &&
  !currentIndicatorSeries

export function renderBarAndCandlePlots({
  attachGridLines,
  attachPriceGridLines,
  barIndexOffset,
  bars,
  indicatorPriceTicks,
  indicatorSeries,
  mainPriceFormat,
  precisionOverride,
  safeResult,
  scriptMetadata,
  showIndicator,
  showPriceScaleLabels,
  structure,
}: RenderBarAndCandlePlotsInput): AnySeriesApi | null {
  const normalizedBarIndexOffset = barIndexOffset ?? 0
  let nextIndicatorSeries = indicatorSeries

  if (showIndicator) {
    safeResult.plotBars.forEach((plot) => {
      const series = structure.plotBars.get(plot.id)
      if (!series) return
      const plotVisible = isPlotPaneDisplayEnabled(plot.display)
      const targetPaneIndex = targetPaneIndexForOhlcPlot(
        plot,
        scriptMetadata,
        structure.indicatorPaneIndex
      )
      const affectsPriceScale = plotFitsMainPriceScale({
        bars,
        targetPaneIndex,
        values: ohlcPlotValues(plot),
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
      const plotBarOptions = {
        priceLineVisible: false,
        lastValueVisible: plotVisible && priceScaleVisible,
        visible: plotVisible,
        ...autoscaleOptionsForPriceScale(affectsPriceScale),
        ...plotPriceFormatOptions,
      }
      const plotBarOptionsKey = optionKey(
        plot.id,
        plotBarOptions.priceLineVisible,
        plotBarOptions.lastValueVisible,
        plotBarOptions.visible,
        affectsPriceScale,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.plotBarsOptionKeys.get(plot.id) !== plotBarOptionsKey) {
        series.applyOptions(plotBarOptions)
        structure.plotBarsOptionKeys.set(plot.id, plotBarOptionsKey)
      }
      const prev = structure.plotBarsDataRefs.get(plot.id)
      if (
        !prev ||
        prev.bars !== bars ||
        prev.plot !== plot ||
        prev.barIndexOffset !== normalizedBarIndexOffset ||
        prev.visible !== plotVisible
      ) {
        series.setData(
          plotVisible ? buildBarPlotData(bars, plot, normalizedBarIndexOffset) : []
        )
        structure.plotBarsDataRefs.set(plot.id, {
          bars,
          plot,
          barIndexOffset: normalizedBarIndexOffset,
          visible: plotVisible,
        })
      }
      if (
        shouldUseOhlcPlotAsIndicatorSeries(
          plotVisible,
          targetPaneIndex,
          structure.indicatorPaneIndex,
          nextIndicatorSeries
        )
      ) {
        nextIndicatorSeries = series
        structure.indicatorSeries = series
        attachGridLines(series, 'indicator')
        attachPriceGridLines(series, 'indicator', indicatorPriceTicks)
      }
    })
  } else {
    structure.plotBars.forEach((series) => {
      series.applyOptions({ visible: false, priceLineVisible: false, lastValueVisible: false })
      series.setData([])
    })
    structure.plotBarsDataRefs.forEach((prev, key) => {
      structure.plotBarsDataRefs.set(key, { ...prev, visible: false })
    })
  }

  if (showIndicator) {
    safeResult.plotCandles.forEach((plot) => {
      const series = structure.plotCandles.get(plot.id)
      if (!series) return
      const plotVisible = isPlotPaneDisplayEnabled(plot.display)
      const targetPaneIndex = targetPaneIndexForOhlcPlot(
        plot,
        scriptMetadata,
        structure.indicatorPaneIndex
      )
      const affectsPriceScale = plotFitsMainPriceScale({
        bars,
        targetPaneIndex,
        values: ohlcPlotValues(plot),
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
      const plotCandleOptions = {
        priceLineVisible: false,
        lastValueVisible: plotVisible && priceScaleVisible,
        visible: plotVisible,
        ...autoscaleOptionsForPriceScale(affectsPriceScale),
        ...plotPriceFormatOptions,
      }
      const plotCandleOptionsKey = optionKey(
        plot.id,
        plotCandleOptions.priceLineVisible,
        plotCandleOptions.lastValueVisible,
        plotCandleOptions.visible,
        affectsPriceScale,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.plotCandlesOptionKeys.get(plot.id) !== plotCandleOptionsKey) {
        series.applyOptions(plotCandleOptions)
        structure.plotCandlesOptionKeys.set(plot.id, plotCandleOptionsKey)
      }
      const prev = structure.plotCandlesDataRefs.get(plot.id)
      if (
        !prev ||
        prev.bars !== bars ||
        prev.plot !== plot ||
        prev.barIndexOffset !== normalizedBarIndexOffset ||
        prev.visible !== plotVisible
      ) {
        series.setData(
          plotVisible ? buildCandlePlotData(bars, plot, normalizedBarIndexOffset) : []
        )
        structure.plotCandlesDataRefs.set(plot.id, {
          bars,
          plot,
          barIndexOffset: normalizedBarIndexOffset,
          visible: plotVisible,
        })
      }
      if (
        shouldUseOhlcPlotAsIndicatorSeries(
          plotVisible,
          targetPaneIndex,
          structure.indicatorPaneIndex,
          nextIndicatorSeries
        )
      ) {
        nextIndicatorSeries = series
        structure.indicatorSeries = series
        attachGridLines(series, 'indicator')
        attachPriceGridLines(series, 'indicator', indicatorPriceTicks)
      }
    })
  } else {
    structure.plotCandles.forEach((series) => {
      series.applyOptions({ visible: false, priceLineVisible: false, lastValueVisible: false })
      series.setData([])
    })
    structure.plotCandlesDataRefs.forEach((prev, key) => {
      structure.plotCandlesDataRefs.set(key, { ...prev, visible: false })
    })
  }

  return nextIndicatorSeries
}
