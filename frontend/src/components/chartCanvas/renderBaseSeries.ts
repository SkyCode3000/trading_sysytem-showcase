import type { IChartApi } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { OhlcvBar } from '../../store/appStore'
import { buildCandles, buildVolume } from './plotSeries'
import { recordChartPerf } from './perf'
import { buildPriceFormatOptions, type SeriesPriceFormat } from './priceFormat'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { PriceGridPane, TimeGridPane } from './renderGridPrimitives'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'

export type AttachGridLines = (series: AnySeriesApi | null, pane: TimeGridPane) => void
export type AttachPriceGridLines = (
  series: AnySeriesApi | null,
  pane: PriceGridPane,
  prices?: number[],
) => void

export const renderCandleSeries = ({
  attachGridLines,
  attachPriceGridLines,
  bars,
  mainPriceFormat,
  priceTicks,
  safeResult,
  showIndicator,
  showSeriesLabels,
  structure,
}: {
  attachGridLines: AttachGridLines
  attachPriceGridLines: AttachPriceGridLines
  bars: OhlcvBar[]
  mainPriceFormat: SeriesPriceFormat | null
  priceTicks?: number[]
  safeResult: SafeResult
  showIndicator: boolean
  showSeriesLabels: boolean
  structure: ChartStructure
}) => {
  const mainPriceFormatOptions = buildPriceFormatOptions(mainPriceFormat)
  const candleOptions = {
    upColor: TV_THEME.up,
    downColor: TV_THEME.down,
    wickUpColor: TV_THEME.up,
    wickDownColor: TV_THEME.down,
    borderUpColor: TV_THEME.up,
    borderDownColor: TV_THEME.down,
    priceLineVisible: showSeriesLabels,
    lastValueVisible: showSeriesLabels,
    ...mainPriceFormatOptions,
  }
  const candleOptionsKey = optionKey(
    candleOptions.upColor,
    candleOptions.downColor,
    candleOptions.wickUpColor,
    candleOptions.wickDownColor,
    candleOptions.borderUpColor,
    candleOptions.borderDownColor,
    candleOptions.priceLineVisible,
    candleOptions.lastValueVisible,
    ...priceFormatKeyParts(mainPriceFormat)
  )
  if (structure.candleSeriesOptionsKey !== candleOptionsKey) {
    structure.candleSeries.applyOptions(candleOptions)
    structure.candleSeriesOptionsKey = candleOptionsKey
  }
  const candleBarcolors = showIndicator ? safeResult.barcolors ?? [] : []
  if (
    structure.candleBarsSource !== bars ||
    structure.candleBarcolorsSource !== candleBarcolors ||
    structure.candleShowIndicator !== showIndicator
  ) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    structure.candleSeries.setData(buildCandles(bars, candleBarcolors))
    structure.candleBarsSource = bars
    structure.candleBarcolorsSource = candleBarcolors
    structure.candleShowIndicator = showIndicator
    if (t0 > 0) recordChartPerf('render_candles_setdata_ms', performance.now() - t0)
  }
  attachGridLines(structure.candleSeries, 'main')
  attachPriceGridLines(structure.candleSeries, 'main', priceTicks)
}

export const renderVolumeSeries = ({
  attachGridLines,
  bars,
  chart,
  showSeriesLabels,
  structure,
}: {
  attachGridLines: AttachGridLines
  bars: OhlcvBar[]
  chart: IChartApi
  showSeriesLabels: boolean
  structure: ChartStructure
}) => {
  if (!structure.volumeSeries || structure.volumePaneIndex === null) return

  const volumeOptions = {
    priceLineVisible: false,
    lastValueVisible: showSeriesLabels,
  }
  const volumeOptionsKey = optionKey(
    volumeOptions.priceLineVisible,
    volumeOptions.lastValueVisible
  )
  if (structure.volumeSeriesOptionsKey !== volumeOptionsKey) {
    structure.volumeSeries.applyOptions(volumeOptions)
    structure.volumeSeriesOptionsKey = volumeOptionsKey
  }
  if (structure.volumeBarsSource !== bars) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    structure.volumeSeries.setData(buildVolume(bars))
    structure.volumeBarsSource = bars
    if (t0 > 0) recordChartPerf('render_volume_setdata_ms', performance.now() - t0)
  }
  const volumeScale = chart.priceScale('volume', structure.volumePaneIndex)
  volumeScale.applyOptions({
    scaleMargins: { top: 0.1, bottom: 0 },
    visible: false,
  })
  attachGridLines(structure.volumeSeries, 'volume')
}
