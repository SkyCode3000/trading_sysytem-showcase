import type {
  BarPlot,
  BoxObject,
  CandlePlot,
  FillDef,
  HlineDef,
  LabelObject,
  LineFillObject,
  LineObject,
  MetricsResponse,
  PlotDef,
  PolylineObject,
  TableObject,
} from './backtestTypes'
import type { BarData } from './marketTypes'
import type { PerformanceSummary, Syminfo } from './runtimeTypes'

export interface RealtimeStartResponse {
  session_id: string
  engine_version: string
  engine_semantics_version: string
  pine_version: string
  ir_version: string
  builtins_version: string
  history_bars: number
  snapshot: RealtimeSnapshot
  performance?: PerformanceSummary
}

export interface RealtimeUpdateResponse {
  session_id: string
  delta: RealtimeDelta
  snapshot?: RealtimeSnapshot
}

export interface RealtimeHistoryResponse {
  session_id: string
  history_bars: number
  snapshot: RealtimeSnapshot
  bars?: BarData[]
  performance?: PerformanceSummary
}

export interface IndexedValue<T> {
  index: number
  value?: T | null
}

export interface ObjectDelta<T> {
  added: T[]
  updated: T[]
  removed: number[]
}

export interface CandleDelta {
  id: string
  index: number
  open?: number | null
  high?: number | null
  low?: number | null
  close?: number | null
  color?: number | null
  wickcolor?: number | null
  bordercolor?: number | null
}

export interface BarDelta {
  id: string
  index: number
  open?: number | null
  high?: number | null
  low?: number | null
  close?: number | null
  color?: number | null
}

export interface RealtimeDelta {
  bar_index: number
  bar_time?: number | null
  plots: Record<string, IndexedValue<number>[]>
  bgcolors: IndexedValue<number>[]
  barcolors: IndexedValue<number>[]
  equity_curve: IndexedValue<number>[]
  plot_candles: CandleDelta[]
  plot_bars: BarDelta[]
  hlines?: HlineDef[]
  fills?: FillDef[]
  plot_definitions?: PlotDef[]
  lines: ObjectDelta<LineObject>
  labels: ObjectDelta<LabelObject>
  boxes: ObjectDelta<BoxObject>
  tables: ObjectDelta<TableObject>
  polylines: ObjectDelta<PolylineObject>
  linefills: ObjectDelta<LineFillObject>
  alerts: unknown[]
  alert_definitions?: unknown[]
  alert_conditions: unknown[]
  strategy_state?: unknown
  metrics?: MetricsResponse | null
}

export interface RealtimeSnapshot {
  bar_index: number
  bar_time?: number | null
  syminfo?: Syminfo
  plots: Record<string, (number | null)[]>
  hlines: HlineDef[]
  fills: FillDef[]
  equity_curve: number[]
  bgcolors: (number | null)[]
  barcolors: (number | null)[]
  plot_candles: CandlePlot[]
  plot_bars: BarPlot[]
  plot_definitions: PlotDef[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  tables: TableObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
  alerts: unknown[]
  alert_definitions: unknown[]
  alert_conditions: unknown[]
  strategy_state?: unknown
  metrics?: MetricsResponse | null
}

export interface EngineCompatResponse {
  supported: boolean
  engine: string
  reason?: string
}
