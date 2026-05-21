import type { IChartApi } from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import { FillBandView } from './customSeries'
import { recordChartPerf } from './perf'
import type { SeriesPriceFormat } from './priceFormat'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import { buildFillSeriesMeta } from './structurePlotModel'

export const createFillSeries = ({
  chart,
  indicatorPaneIndex,
  mainPriceFormat,
  plotDefMap,
  safeResult,
  scriptMetadata,
  series,
}: {
  chart: IChartApi
  indicatorPaneIndex: number
  mainPriceFormat: SeriesPriceFormat | null
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  series: AnySeriesApi[]
}) => {
  const fillBuildMeta = buildFillSeriesMeta({
    fills: safeResult.fills,
    hlineDefMap: new Map((safeResult.hlines ?? []).map((hline) => [hline.title, hline])),
    plotDefMap,
    scriptMetadata,
    indicatorPaneIndex,
    mainPriceFormat,
  })
  const fillSeries = new Map<string, AnySeriesApi>()
  const fillSeriesStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  fillBuildMeta.forEach(({ key, targetPaneIndex, options }) => {
    const seriesApi = chart.addCustomSeries(
      new FillBandView(),
      options,
      targetPaneIndex
    )
    series.push(seriesApi)
    fillSeries.set(key, seriesApi)
  })
  if (fillSeriesStart > 0) {
    recordChartPerf('structure_build_fills_ms', performance.now() - fillSeriesStart)
  }

  return fillSeries
}
