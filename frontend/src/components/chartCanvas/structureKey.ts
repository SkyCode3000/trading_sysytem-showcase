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

let previousStructureKeyInput:
  | {
      plotDefs: SafeResult['plotDefinitions']
      fills: SafeResult['fills']
      plotBars: SafeResult['plotBars']
      plotCandles: SafeResult['plotCandles']
      overlay: boolean
      showVolume: boolean
      paneProportions?: PaneProportions
      plotStyles?: Record<string, PlotStyleOverride> | null
    }
  | null = null
let previousStructureKey = ''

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
  const overlay = scriptMetadata?.overlay ?? true
  if (
    previousStructureKeyInput &&
    previousStructureKeyInput.plotDefs === plotDefs &&
    previousStructureKeyInput.fills === fills &&
    previousStructureKeyInput.plotBars === plotBars &&
    previousStructureKeyInput.plotCandles === plotCandles &&
    previousStructureKeyInput.overlay === overlay &&
    previousStructureKeyInput.showVolume === showVolume &&
    previousStructureKeyInput.paneProportions === paneProportions &&
    previousStructureKeyInput.plotStyles === plotStyles
  ) {
    return previousStructureKey
  }
  const key = JSON.stringify({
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
  previousStructureKeyInput = {
    plotDefs,
    fills,
    plotBars,
    plotCandles,
    overlay,
    showVolume,
    paneProportions,
    plotStyles,
  }
  previousStructureKey = key
  return key
}
