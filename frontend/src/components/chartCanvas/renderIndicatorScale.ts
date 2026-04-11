import type { IChartApi } from 'lightweight-charts'
import type { ChartStructure } from './structure'

export const applyIndicatorScaleMargins = ({
  chart,
  indicatorScaleMargins,
  structure,
}: {
  chart: IChartApi
  indicatorScaleMargins?: { top: number; bottom: number } | null
  structure: ChartStructure
}) => {
  if (!indicatorScaleMargins || structure.indicatorPaneIndex === 0) return
  const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
  indicatorScale.applyOptions({ scaleMargins: indicatorScaleMargins })
}
