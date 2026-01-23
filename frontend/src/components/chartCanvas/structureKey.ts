import type { ScriptMetadata } from '../../lib/api'
import type { SafeResult } from './safeResult'
import type { PaneProportions } from './panes'
import type { PlotStyle as PlotStyleOverride } from '../../store/appStore'

type StructureKeyInput = {
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showVolume: boolean
  paneProportions?: PaneProportions
  plotStyles?: Record<string, PlotStyleOverride> | null
}

export const buildStructureKey = ({
  safeResult,
  scriptMetadata,
  showVolume,
  paneProportions,
  plotStyles,
}: StructureKeyInput) => {
  const plotDefs = safeResult.plotDefinitions ?? []
  const fills = safeResult.fills ?? []
  const plotBars = safeResult.plotBars ?? []
  const plotCandles = safeResult.plotCandles ?? []
  return JSON.stringify({
    overlay: scriptMetadata?.overlay ?? true,
    showVolume,
    paneProportions: paneProportions ?? null,
    plots: plotDefs.map((plot) => ({
      id: plot.id,
      plot_type: plot.plot_type,
      linewidth: plot.linewidth,
      style: plot.style,
      trackprice: plot.trackprice,
      histbase: plot.histbase ?? null,
      offset: plot.offset,
      show_last: plot.show_last ?? null,
      precision: plot.precision ?? null,
      force_overlay: plot.force_overlay ?? null,
      series_type: plotStyles?.[plot.id]?.seriesType ?? null,
    })),
    fills: fills.map((fill) => ({
      plot1_id: fill.plot1_id,
      plot2_id: fill.plot2_id,
      color: fill.color,
    })),
    plotBars: plotBars.map((plot) => plot.id),
    plotCandles: plotCandles.map((plot) => plot.id),
  })
}
