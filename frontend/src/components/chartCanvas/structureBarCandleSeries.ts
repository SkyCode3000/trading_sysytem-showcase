import { BarSeries, CandlestickSeries, type IChartApi } from 'lightweight-charts'
import { recordChartPerf } from './perf'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'

export const createBarAndCandlePlotSeries = ({
  chart,
  safeResult,
  series,
}: {
  chart: IChartApi
  safeResult: SafeResult
  series: AnySeriesApi[]
}) => {
  const plotBars = new Map<string, AnySeriesApi>()
  const plotBarsStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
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
  if (plotBarsStart > 0) {
    recordChartPerf('structure_build_plot_bars_ms', performance.now() - plotBarsStart)
  }

  const plotCandles = new Map<string, AnySeriesApi>()
  const plotCandlesStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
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
  if (plotCandlesStart > 0) {
    recordChartPerf('structure_build_plot_candles_ms', performance.now() - plotCandlesStart)
  }

  return { plotBars, plotCandles }
}
