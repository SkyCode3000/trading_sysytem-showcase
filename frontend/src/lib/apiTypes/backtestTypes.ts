import type { PerformanceSummary, Syminfo } from './runtimeTypes'

export interface BacktestResponse {
  run_id: string
  run_hash: string
  engine_version: string
  engine_semantics_version: string
  pine_version: string
  ir_version: string
  builtins_version: string
  engine_used?: string
  engine_attempted?: string
  engine_fallback_reason?: string
  syminfo?: Syminfo
  metrics: MetricsResponse | null
  trades: TradeResponse[]
  open_trades?: OpenTradeResponse[]
  equity_curve: number[]
  plots: Record<string, (number | null)[]>
  plot_colors?: Record<string, (number | null)[]>
  hlines?: HlineDef[]
  fills?: FillDef[]
  bgcolors?: (number | null)[]
  barcolors?: (number | null)[]
  plot_candles?: CandlePlot[]
  plot_bars?: BarPlot[]
  plot_definitions?: PlotDef[]
  logs?: string[]
  lines?: LineObject[]
  labels?: LabelObject[]
  boxes?: BoxObject[]
  tables?: TableObject[]
  polylines?: PolylineObject[]
  linefills?: LineFillObject[]
  performance?: PerformanceSummary
}

export interface MetricsResponse {
  net_profit: number
  net_profit_percent: number
  gross_profit: number
  gross_loss: number
  total_trades: number
  winning_trades: number
  losing_trades: number
  win_rate: number
  profit_factor: number
  max_drawdown: number
  max_drawdown_percent: number
  sharpe_ratio: number
}

export interface TradeResponse {
  entry_bar: number
  entry_time: number
  entry_price: number
  entry_equity: number
  exit_bar: number
  exit_time: number
  exit_price: number
  qty: number
  direction: string
  pnl: number
  commission: number
  entry_id: string
  exit_id?: string | null
  entry_comment?: string | null
  exit_comment?: string | null
  max_drawdown: number
  max_drawdown_percent: number
  max_runup: number
  max_runup_percent: number
  id: string
}

export interface OpenTradeResponse {
  entry_bar: number
  entry_time: number
  entry_price: number
  entry_equity: number
  qty: number
  direction: string
  pnl: number
  commission: number
  entry_id: string
  entry_comment?: string | null
  max_drawdown: number
  max_drawdown_percent: number
  max_runup: number
  max_runup_percent: number
  id: string
}

export interface PlotDef {
  id: string
  title: string
  plot_type: PlotType
  color?: number | null
  linewidth: number
  style: PlotStyle
  trackprice: boolean
  histbase?: number | null
  offset: number
  join?: boolean | null
  editable?: boolean | null
  show_last?: number | null
  display?: number | null
  format?: string | null
  precision?: number | null
  force_overlay?: boolean | null
  style_code?: number | null
  location?: number | null
  shape?: string | null
  size?: string | null
  text?: string | null
  textcolor?: number | null
  minheight?: number | null
  maxheight?: number | null
}

export type PlotType =
  | 'Line'
  | 'Histogram'
  | 'Cross'
  | 'Circle'
  | 'Columns'
  | 'Area'
  | 'AreaBr'
  | 'LineBr'
  | 'Stepline'
  | 'SteplineWithDiamonds'
  | 'SteplineBr'

export type PlotStyle =
  | 'Solid'
  | 'Dotted'
  | 'Dashed'
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'ArrowBoth'

export interface HlineDef {
  price: number
  title: string
  color: number
  linestyle: PlotStyle
  linewidth: number
  display?: number | null
}

export interface FillDef {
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
}

export interface CandlePlot {
  id: string
  title: string
  show_last?: number | null
  display?: number | null
  force_overlay?: boolean | null
  format?: string | null
  precision?: number | null
  open: (number | null)[]
  high: (number | null)[]
  low: (number | null)[]
  close: (number | null)[]
  color: (number | null)[]
  wickcolor: (number | null)[]
  bordercolor: (number | null)[]
}

export interface BarPlot {
  id: string
  title: string
  show_last?: number | null
  display?: number | null
  force_overlay?: boolean | null
  format?: string | null
  precision?: number | null
  open: (number | null)[]
  high: (number | null)[]
  low: (number | null)[]
  close: (number | null)[]
  color: (number | null)[]
}

export interface LineObject {
  id: number
  x1: number
  y1: number
  x2: number
  y2: number
  xloc?: string | null
  extend?: number | null
  color?: number | null
  style?: number | null
  width: number
  force_overlay: boolean
}

export interface LabelObject {
  id: number
  x: number
  y: number
  text: string
  xloc?: string | null
  yloc?: string | null
  color?: number | null
  style?: number | null
  textcolor?: number | null
  size?: number | null
  textalign?: number | null
  tooltip: string
  text_font_family?: number | null
  force_overlay: boolean
  text_formatting?: number | null
}

export interface BoxObject {
  id: number
  left: number
  top: number
  right: number
  bottom: number
  border_color?: number | null
  border_width: number
  border_style?: number | null
  extend?: number | null
  xloc?: string | null
  bgcolor?: number | null
  text: string
  text_size?: number | null
  text_color?: number | null
  text_halign?: number | null
  text_valign?: number | null
  text_wrap?: number | null
  text_font_family?: number | null
  text_formatting?: number | null
  force_overlay: boolean
}

export interface TableCell {
  text: string
  width: number
  height: number
  text_color?: number | null
  text_halign?: number | null
  text_valign?: number | null
  text_size: number
  bgcolor?: number | null
  tooltip: string
  text_font_family?: number | null
  text_formatting?: number | null
  is_merged: boolean
  merge_start_col: number
  merge_start_row: number
  merge_end_col: number
  merge_end_row: number
}

export interface TableObject {
  id: number
  position: number
  columns: number
  rows: number
  bgcolor?: number | null
  frame_color?: number | null
  frame_width: number
  border_color?: number | null
  border_width: number
  force_overlay: boolean
  cells: Record<string, TableCell>
}

export interface ChartPoint {
  index: number
  time: number
  price: number
}

export interface PolylineObject {
  id: number
  points: ChartPoint[]
  curved: boolean
  closed: boolean
  xloc?: string | null
  line_color?: number | null
  fill_color?: number | null
  line_style?: number | null
  line_width: number
  force_overlay: boolean
}

export interface LineFillObject {
  id: number
  line1: number
  line2: number
  color?: number | null
}
