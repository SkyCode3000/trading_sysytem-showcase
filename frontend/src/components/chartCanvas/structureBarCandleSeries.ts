import { BarSeries, CandlestickSeries, type IChartApi } from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import { recordChartPerf } from './perf'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'

const targetPaneIndexForOhlcPlot = (
  plot: { force_overlay?: boolean | null },
  scriptMetadata: ScriptMetadata | null,
  indicatorPaneIndex: number
): number => (plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex)

export const createBarAndCandlePlotSeries = ({
  chart,
  indicatorPaneIndex,
  safeResult,
  scriptMetadata,
  series,
}: {
  chart: IChartApi
  indicatorPaneIndex: number
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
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
      targetPaneIndexForOhlcPlot(plot, scriptMetadata, indicatorPaneIndex)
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
      targetPaneIndexForOhlcPlot(plot, scriptMetadata, indicatorPaneIndex)
    )
    series.push(seriesApi)
    plotCandles.set(plot.id, seriesApi)
  })
  if (plotCandlesStart > 0) {
    recordChartPerf('structure_build_plot_candles_ms', performance.now() - plotCandlesStart)
  }

  return { plotBars, plotCandles }
}
