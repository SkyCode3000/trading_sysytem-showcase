import type { BacktestResult } from '../../store/appStore'
import type {
  BarPlot,
  BoxObject,
  CandlePlot,
  LabelObject,
  LineFillObject,
  LineObject,
  PlotDef,
  PlotStyle,
  PolylineObject,
  TableObject,
} from '../../lib/api'

export type SafeResult = {
  pineVersion?: string | null
  trades: BacktestResult['trades']
  plots: Record<string, (number | null)[]>
  plotColors: Record<string, (number | null)[]>
  plotDefinitions: PlotDef[]
  hlines: {
    price: number
    title: string
    color: number
    linestyle: PlotStyle
    linewidth: number
    display?: number | null
  }[]
  fills: {
    plot1_id: string
    plot2_id: string
    color: number
    colors?: (number | null)[] | null
    top_values?: (number | null)[] | null
    bottom_values?: (number | null)[] | null
    top_colors?: (number | null)[] | null
    bottom_colors?: (number | null)[] | null
    title?: string | null
    show_last?: number | null
    fillgaps?: boolean | null
    display?: number | null
  }[]
  bgcolors: (number | null)[]
  barcolors: (number | null)[]
  plotCandles: CandlePlot[]
  plotBars: BarPlot[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  tables: TableObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
}

const DEFAULT_SAFE_RESULT: SafeResult = {
  pineVersion: null,
  trades: [],
  plots: {},
  plotColors: {},
  plotDefinitions: [],
  hlines: [],
  fills: [],
  bgcolors: [],
  barcolors: [],
  plotCandles: [],
  plotBars: [],
  lines: [],
  labels: [],
  boxes: [],
  tables: [],
  polylines: [],
  linefills: [],
}

const arrayOr = <T>(value: T[] | null | undefined): T[] => (Array.isArray(value) ? value : [])

const recordOr = <T>(value: Record<string, T> | null | undefined): Record<string, T> =>
  value && typeof value === 'object' ? value : {}

export const buildSafeResult = (result: BacktestResult | null): SafeResult => {
  if (!result) return DEFAULT_SAFE_RESULT
  return {
    pineVersion: result.pineVersion ?? null,
    trades: arrayOr(result.trades),
    plots: recordOr(result.plots),
    plotColors: recordOr(result.plotColors),
    plotDefinitions: arrayOr(result.plotDefinitions),
    hlines: arrayOr(result.hlines),
    fills: arrayOr(result.fills),
    bgcolors: arrayOr(result.bgcolors),
    barcolors: arrayOr(result.barcolors),
    plotCandles: arrayOr(result.plotCandles),
    plotBars: arrayOr(result.plotBars),
    lines: arrayOr(result.lines),
    labels: arrayOr(result.labels),
    boxes: arrayOr(result.boxes),
    tables: arrayOr(result.tables),
    polylines: arrayOr(result.polylines),
    linefills: arrayOr(result.linefills),
  }
}
