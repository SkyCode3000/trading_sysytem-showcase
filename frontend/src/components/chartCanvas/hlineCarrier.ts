import {
  LineSeries,
  type IChartApi,
  type LineData,
  type UTCTimestamp,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { OhlcvBar } from '../../store/appStore'
import { toTimestamp, withAlpha } from './helpers'
import type { AttachGridLines, AttachPriceGridLines } from './renderBaseSeries'
import { isPlotPaneDisplayEnabled } from './renderPlotContext'
import type { ChartRenderAttachments } from './renderTypes'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structureTypes'

export const visibleHlinePrices = (hlines: SafeResult['hlines']): number[] =>
  hlines
    .filter((hline) => isPlotPaneDisplayEnabled(hline.display))
    .map((hline) => hline.price)
    .filter((price) => Number.isFinite(price))

export const buildHlineCarrierData = (
  bars: OhlcvBar[],
  prices: readonly number[]
): LineData<UTCTimestamp>[] => {
  if (bars.length === 0 || prices.length === 0) return []
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const firstTime = toTimestamp(bars[0].time)
  const lastTime = toTimestamp(bars[bars.length - 1].time)
  if (firstTime === lastTime) return [{ time: firstTime, value: min }]
  return [
    { time: firstTime, value: min },
    { time: lastTime, value: max },
  ]
}

export const clearHlineCarrierAnchor = (structure: ChartStructure) => {
  const carrier = structure.hlineCarrierSeries
  if (!carrier) return
  carrier.setData([])
  structure.hlineCarrierPricesKey = ''
  if (structure.indicatorSeries === carrier) {
    structure.indicatorSeries = null
  }
}

export const syncIndicatorHlineCarrierSeries = ({
  attachGridLines,
  attachPriceGridLines,
  attachments,
  bars,
  chart,
  hlines,
  indicatorPaneIndex,
  indicatorPriceTicks,
  structure,
}: {
  attachGridLines: AttachGridLines
  attachPriceGridLines: AttachPriceGridLines
  attachments: ChartRenderAttachments
  bars: OhlcvBar[]
  chart: IChartApi
  hlines: SafeResult['hlines']
  indicatorPaneIndex: number
  indicatorPriceTicks?: number[]
  structure: ChartStructure
}): AnySeriesApi | null => {
  const prices = visibleHlinePrices(hlines)
  if (indicatorPaneIndex === 0 || prices.length === 0) {
    if (structure.hlineCarrierSeries) {
      clearHlineCarrierAnchor(structure)
      structure.hlineCarrierBarsSource = bars
    }
    return null
  }

  if (!structure.hlineCarrierSeries) {
    structure.hlineCarrierSeries = chart.addSeries(
      LineSeries,
      {
        color: withAlpha(TV_THEME.textStrong, 0),
        lineWidth: 1,
        lineVisible: false,
        lastValueVisible: false,
        priceLineVisible: false,
      },
      indicatorPaneIndex
    )
    attachments.createdSeries.push(structure.hlineCarrierSeries)
  }

  const pricesKey = prices.join(':')
  if (
    structure.hlineCarrierBarsSource !== bars ||
    structure.hlineCarrierPricesKey !== pricesKey
  ) {
    structure.hlineCarrierSeries.setData(buildHlineCarrierData(bars, prices))
    structure.hlineCarrierBarsSource = bars
    structure.hlineCarrierPricesKey = pricesKey
  }
  if (!structure.indicatorSeries) {
    structure.indicatorSeries = structure.hlineCarrierSeries
  }
  attachGridLines(structure.hlineCarrierSeries, 'indicator')
  attachPriceGridLines(structure.hlineCarrierSeries, 'indicator', indicatorPriceTicks)
  return structure.hlineCarrierSeries
}
