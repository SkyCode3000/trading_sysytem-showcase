import type { OhlcvBar } from '../../store/appStore'
import {
  buildBarPlotData,
  buildCandlePlotData,
} from './plotSeries'
import {
  buildPriceFormatOptions,
  type SeriesPriceFormat,
} from './priceFormat'
import {
  isPlotPaneDisplayEnabled,
  isPlotPriceScaleDisplayEnabled,
} from './renderPlotContext'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { SafeResult } from './safeResult'
import type { ChartStructure } from './structure'

type RenderBarAndCandlePlotsInput = {
  barIndexOffset?: number
  bars: OhlcvBar[]
  mainPriceFormat: SeriesPriceFormat | null
  safeResult: SafeResult
  showIndicator: boolean
  showPriceScaleLabels: boolean
  structure: ChartStructure
}

export function renderBarAndCandlePlots({
  barIndexOffset,
  bars,
  mainPriceFormat,
  safeResult,
  showIndicator,
  showPriceScaleLabels,
  structure,
}: RenderBarAndCandlePlotsInput) {
  const mainPriceFormatOptions = buildPriceFormatOptions(mainPriceFormat)
  const normalizedBarIndexOffset = barIndexOffset ?? 0

  if (showIndicator) {
    safeResult.plotBars.forEach((plot) => {
      const series = structure.plotBars.get(plot.id)
      if (!series) return
      const plotVisible = isPlotPaneDisplayEnabled(plot.display)
      const priceScaleVisible = showPriceScaleLabels && isPlotPriceScaleDisplayEnabled(plot.display)
      const plotBarOptions = {
        priceLineVisible: false,
        lastValueVisible: plotVisible && priceScaleVisible,
        visible: plotVisible,
        ...mainPriceFormatOptions,
      }
      const plotBarOptionsKey = optionKey(
        plot.id,
        plotBarOptions.priceLineVisible,
        plotBarOptions.lastValueVisible,
        plotBarOptions.visible,
        ...priceFormatKeyParts(mainPriceFormat)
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
      const priceScaleVisible = showPriceScaleLabels && isPlotPriceScaleDisplayEnabled(plot.display)
      const plotCandleOptions = {
        priceLineVisible: false,
        lastValueVisible: plotVisible && priceScaleVisible,
        visible: plotVisible,
        ...mainPriceFormatOptions,
      }
      const plotCandleOptionsKey = optionKey(
        plot.id,
        plotCandleOptions.priceLineVisible,
        plotCandleOptions.lastValueVisible,
        plotCandleOptions.visible,
        ...priceFormatKeyParts(mainPriceFormat)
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
}
