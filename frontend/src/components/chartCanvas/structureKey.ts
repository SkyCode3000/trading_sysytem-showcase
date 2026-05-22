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
      hlines: SafeResult['hlines']
      plotBars: SafeResult['plotBars']
      plotCandles: SafeResult['plotCandles']
      pineVersion?: string | null
      overlay: boolean
      behindChart?: boolean | null
      showVolume: boolean
      paneProportions?: PaneProportions
      plotStyles?: Record<string, PlotStyleOverride> | null
    }
  | null = null
let previousStructureKey = ''

const formatPaneProportions = (paneProportions?: PaneProportions) => {
  if (!paneProportions) return 'n'
  return `${paneProportions.main}:${paneProportions.indicator}`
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
  const hlines = safeResult.hlines ?? []
  const plotBars = safeResult.plotBars ?? []
  const plotCandles = safeResult.plotCandles ?? []
  const pineVersion = safeResult.pineVersion ?? null
  const overlay = scriptMetadata?.overlay ?? true
  const behindChart = scriptMetadata?.behind_chart ?? null
  if (
    previousStructureKeyInput &&
    previousStructureKeyInput.plotDefs === plotDefs &&
    previousStructureKeyInput.fills === fills &&
    previousStructureKeyInput.hlines === hlines &&
    previousStructureKeyInput.plotBars === plotBars &&
    previousStructureKeyInput.plotCandles === plotCandles &&
    previousStructureKeyInput.pineVersion === pineVersion &&
    previousStructureKeyInput.overlay === overlay &&
    previousStructureKeyInput.behindChart === behindChart &&
    previousStructureKeyInput.showVolume === showVolume &&
    previousStructureKeyInput.paneProportions === paneProportions &&
    previousStructureKeyInput.plotStyles === plotStyles
  ) {
    return previousStructureKey
  }
  const plotsKey = plotDefs
    .map((plot) =>
      [
        plot.id,
        plot.plot_type,
        plot.linewidth,
        plot.style,
        plot.join ?? '',
        plot.trackprice ? 1 : 0,
        plot.histbase ?? '',
        plot.offset,
        plot.show_last ?? '',
        plot.display ?? '',
        plot.precision ?? '',
        plot.force_overlay ?? '',
        plot.location ?? '',
        plot.shape ?? '',
        plot.size ?? '',
        plot.text ?? '',
        plot.textcolor ?? '',
        plot.minheight ?? '',
        plot.maxheight ?? '',
        plotStyles?.[plot.id]?.seriesType ?? '',
      ].join(':')
    )
    .join('|')
  const fillsKey = fills
    .map(
      (fill) =>
        `${fill.plot1_id}:${fill.plot2_id}:${fill.title ?? ''}:${fill.color}:${fill.top_values?.length ?? ''}:${fill.bottom_values?.length ?? ''}:${fill.top_colors?.length ?? ''}:${fill.bottom_colors?.length ?? ''}:${fill.show_last ?? ''}:${fill.fillgaps ?? ''}:${fill.display ?? ''}`
    )
    .join('|')
  const hlinesKey = hlines
    .map((hline) =>
      `${hline.title}:${hline.price}:${hline.color}:${hline.linestyle}:${hline.linewidth}:${hline.display ?? ''}`
    )
    .join('|')
  const plotBarsKey = plotBars
    .map(
      (plot) =>
        `${plot.id}:${plot.show_last ?? ''}:${plot.display ?? ''}:${plot.force_overlay ?? ''}`
    )
    .join('|')
  const plotCandlesKey = plotCandles
    .map(
      (plot) =>
        `${plot.id}:${plot.show_last ?? ''}:${plot.display ?? ''}:${plot.force_overlay ?? ''}`
    )
    .join('|')
  const key = [
    `o:${overlay ? 1 : 0}`,
    `bc:${behindChart ?? ''}`,
    `pv:${pineVersion ?? ''}`,
    `v:${showVolume ? 1 : 0}`,
    `pp:${formatPaneProportions(paneProportions)}`,
    `p:${plotsKey}`,
    `f:${fillsKey}`,
    `h:${hlinesKey}`,
    `b:${plotBarsKey}`,
    `c:${plotCandlesKey}`,
  ].join(';')
  previousStructureKeyInput = {
    plotDefs,
    fills,
    hlines,
    plotBars,
    plotCandles,
    pineVersion,
    overlay,
    behindChart,
    showVolume,
    paneProportions,
    plotStyles,
  }
  previousStructureKey = key
  return key
}
