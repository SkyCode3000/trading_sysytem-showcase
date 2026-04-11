import type { IChartApi } from 'lightweight-charts'
import type { ScriptMetadata } from '../../lib/api'
import { resolvePaneStretch, type PaneProportions } from './panes'

export const setupChartStructurePanes = ({
  chart,
  paneProportions,
  scriptMetadata,
  showVolume,
}: {
  chart: IChartApi
  paneProportions?: PaneProportions
  scriptMetadata: ScriptMetadata | null
  showVolume: boolean
}) => {
  const mainPane = chart.panes()[0]
  const hasIndicatorPane = Boolean(scriptMetadata && !scriptMetadata.overlay)
  const hasVolumePane = showVolume
  const { mainStretch, indicatorStretch } = resolvePaneStretch(
    paneProportions,
    hasIndicatorPane,
    hasVolumePane
  )
  mainPane.setStretchFactor(mainStretch)

  let indicatorPaneIndex = 0
  if (hasIndicatorPane) {
    const indicatorPane = chart.addPane()
    indicatorPane.setStretchFactor(indicatorStretch)
    indicatorPaneIndex = indicatorPane.paneIndex()
  }

  let volumePaneIndex: number | null = null
  if (hasVolumePane) {
    const volumePane = chart.addPane()
    volumePane.setStretchFactor(1)
    volumePaneIndex = volumePane.paneIndex()
  }

  return { indicatorPaneIndex, volumePaneIndex }
}
