import {
  CandlestickSeries,
  HistogramSeries,
  type IChartApi,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { AnySeriesApi } from './seriesTypes'

export const createBaseChartSeries = ({
  chart,
  series,
  volumePaneIndex,
}: {
  chart: IChartApi
  series: AnySeriesApi[]
  volumePaneIndex: number | null
}) => {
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

  let volumeSeries: AnySeriesApi | null = null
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

  return { candleSeries, volumeSeries }
}
