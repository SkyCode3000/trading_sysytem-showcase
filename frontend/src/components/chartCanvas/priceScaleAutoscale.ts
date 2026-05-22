import type { IChartApi, IPriceScaleApi } from 'lightweight-charts'
import type { ChartStructure } from './structure'

type ScaleMargins = { top: number; bottom: number }

export const enablePriceAutoscale = (
  scale: IPriceScaleApi | null | undefined,
  margins?: ScaleMargins | null,
) => {
  if (!scale) return
  scale.applyOptions({
    autoScale: true,
    ...(margins ? { scaleMargins: margins } : {}),
  })
  scale.setAutoScale(true)
}

export const enableStructureAutoscale = ({
  chart,
  indicatorMargins,
  mainMargins,
  structure,
}: {
  chart: IChartApi
  indicatorMargins?: ScaleMargins | null
  mainMargins?: ScaleMargins | null
  structure: ChartStructure
}) => {
  enablePriceAutoscale(structure.candleSeries.priceScale(), mainMargins)
  if (structure.indicatorPaneIndex !== 0) {
    enablePriceAutoscale(
      structure.indicatorSeries?.priceScale() ?? chart.priceScale('right', structure.indicatorPaneIndex),
      indicatorMargins,
    )
  }
}
