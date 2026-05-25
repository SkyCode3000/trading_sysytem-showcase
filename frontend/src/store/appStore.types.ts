import type {
  BarPlot,
  BoxObject,
  CandlePlot,
  FillDef,
  HlineDef,
  LabelObject,
  LineFillObject,
  LineObject,
  PerformanceSummary,
  PlotDef,
  PolylineObject,
  Syminfo,
  TableObject,
} from '../lib/api'

export interface BacktestResult {
  runId: string
  runHash: string
  pineVersion?: string | null
  sourceBarIndexOffset?: number
  barsContextLength?: number
  engineUsed?: string
  engineAttempted?: string
  engineFallbackReason?: string
  syminfo?: Syminfo | null
  performance?: PerformanceSummary
  metrics: {
    netProfit: number
    netProfitPercent: number
    grossProfit: number
    grossLoss: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    winRate: number
    profitFactor: number
    maxDrawdown: number
    maxDrawdownPercent: number
    sharpeRatio: number
  } | null
  trades: Trade[]
  equityCurve: number[]
  plots: Record<string, (number | null)[]>
  plotColors: Record<string, (number | null)[]>
  plotDefinitions: PlotDef[]
  hlines: HlineDef[]
  fills: FillDef[]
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
  runtimeLogs: string[]
}

export interface Trade {
  entryBar: number
  entryTime: number
  entryPrice: number
  entryEquity: number
  exitBar: number
  exitTime: number
  exitPrice: number
  qty: number
  direction: string
  pnl: number
  commission: number
  entryId: string
  exitId: string | null
  entryComment: string | null
  exitComment: string | null
  maxDrawdown: number
  maxDrawdownPercent: number
  maxRunup: number
  maxRunupPercent: number
  id: string
}

export interface OhlcvBar {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface SavedScript {
  id: string
  name: string
  code?: string
  kind?: string
  version?: number
  isPublic?: boolean
  createdAt: number
  updatedAt: number
}

export type EditorDialog = 'new' | 'save' | 'saveAs' | 'load' | 'history'

export type ChartViewRange = {
  from: number
  to: number
  barSpacing?: number
  rightOffset?: number
  leftOffset?: number
  fromIndex?: number
  toIndex?: number
  priceRange?: { min: number; max: number }
  autoScale?: boolean
}
