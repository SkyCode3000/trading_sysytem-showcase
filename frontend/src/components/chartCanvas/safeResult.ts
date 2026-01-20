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
  trades: { entryBar: number; exitBar: number; entryPrice: number; exitPrice: number }[]
  plots: Record<string, (number | null)[]>
  plotColors: Record<string, (number | null)[]>
  plotDefinitions: PlotDef[]
  hlines: { price: number; title: string; color: number; linestyle: PlotStyle; linewidth: number }[]
  fills: { plot1_id: string; plot2_id: string; color: number }[]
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

export const buildSafeResult = (result: BacktestResult | null): SafeResult =>
  result ?? DEFAULT_SAFE_RESULT
