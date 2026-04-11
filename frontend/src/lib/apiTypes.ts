export type {
  NotificationChannelSettings,
  NotificationEventSettings,
  NotificationGroupSettings,
  NotificationSettingsResponse,
  NotificationSettingsUpdateRequest,
  NotificationsResponse,
  TelegramSettingsResponse,
  UserNotification,
} from './apiTypes/notificationTypes'
export type {
  AiChatRequestMessage,
  AiChatResponse,
  AiConversation,
  AiMessage,
  AiSettingsResponse,
  RunPythonResponse,
  SandboxTableData,
  WebFetchResponse,
  WebSearchResponse,
  WebSearchResult,
} from './apiTypes/aiTypes'

export type {
  ScriptResponse,
  ScriptSummaryResponse,
  StrategyResponse,
} from './apiTypes/scriptTypes'
export type {
  TradingViewCollectorConfig,
  TradingViewCollectorLogEntry,
  TradingViewCollectorServiceSnapshot,
  TradingViewCollectorServiceStatusResponse,
  TradingViewCollectorSnapshot,
  TradingViewCollectorStatusResponse,
  TradingViewCommentsResponse,
  TradingViewIgnoredAttempt,
  TradingViewIgnoredAttemptUpsertEvent,
  TradingViewIgnoredAttemptsResponse,
  TradingViewImportArtifactKind,
  TradingViewImportResponse,
  TradingViewImportedStrategy,
  TradingViewImportUpsertEvent,
  TradingViewImportsResponse,
  TradingViewRecheckImportsResponse,
  TradingViewRunArtifact,
  TradingViewRunLogEntry,
  TradingViewRunSnapshot,
  TradingViewRunStatusResponse,
  TradingViewSearchItem,
  TradingViewSearchResponse,
  TradingViewStoredComment,
} from './apiTypes/tradingViewTypes'
export type {
  StrategyCompileArtifact,
  StrategyCompileStatus,
} from './apiTypes/strategyCompileTypes'
export type {
  BotFillRecord,
  BotLogRecord,
  BotOrderRecord,
  BotPositionActionResponse,
  BotResponse,
  BotStats,
} from './apiTypes/botTypes'
export type {
  ExtractInputsResponse,
  GridOptimizeRequest,
  GridOptimizeResponse,
  GridResult,
  InputSchemaItem,
  OptimizerExecutionMode,
  OptimizerGridPreset,
  OptimizerGridPresetListResponse,
  OptimizerGridPresetParamOverride,
  OptimizerGridPresetScope,
  OptimizerRelativeRange,
  OptimizerRelativeRangeUnit,
  OptimizerRunDetailResponse,
  OptimizerRunRequest,
  OptimizerRunRequestSummary,
  OptimizerRunResponse,
  OptimizerRunResultSummary,
  OptimizerRunSummary,
  OptimizerRunsResponse,
  OptimizerSchedule,
  OptimizerScheduleCadence,
  OptimizerScheduleListResponse,
  OptimizerScheduleUpsertRequest,
  ParamRangeOverride,
} from './apiTypes/optimizerTypes'

export interface CompileResponse {
  ir_id: string
  inputs_schema: InputSchema[]
  diagnostics: Diagnostic[]
  compile_log: CompileLogEntry[]
  script_metadata: ScriptMetadata
  engine_version: string
  engine_semantics_version: string
  performance?: CompilePerformance
}

export interface PerformanceStage {
  name: string
  duration_ms: number
}

export interface CompilePerformance {
  total_ms: number
  stages: PerformanceStage[]
  counts: {
    tokens: number
    inputs: number
    instructions: number
    functions: number
  }
  from_cache: boolean
}

export interface RuntimePerformance {
  total_ms: number
  setup_ms: number
  reconstruct_ms: number
  transform_ms: number
  execute_ms: number
  plot_ms: number
  equity_ms: number
  finalize_ms: number
  bars_in: number
  bars_out: number
  bars: number
  bars_processed_total: number
  is_realtime: boolean
  avg_bar_ms: number
  bars_per_sec: number
}

export interface PerformanceSummary {
  compile?: CompilePerformance
  runtime?: RuntimePerformance
}

export interface CompileLogEntry {
  level: string
  message: string
  line?: number
  col?: number
}

export interface ScriptMetadata {
  title?: string | null
  shorttitle?: string | null
  overlay: boolean
  format?: string | null
  precision?: number | null
  scale?: string | null
  timeframe?: string | null
  timeframe_gaps?: boolean | null
  explicit_plot_zorder?: boolean | null
  behind_chart?: boolean | null
}

export interface Syminfo {
  mintick?: number | null
  minmove?: number | null
  pricescale?: number | null
  timezone?: string | null
  session?: string | null
  ticker?: string | null
  tickerid?: string | null
  prefix?: string | null
  currency?: string | null
  basecurrency?: string | null
  description?: string | null
  symbol_type?: string | null
  volumetype?: string | null
}

export interface MeResponse {
  id: string
  email: string
  display_name?: string | null
}

export interface ProfileResponse {
  id: string
  email: string
  display_name?: string | null
  locale?: string | null
  timezone?: string | null
  theme_id?: string | null
  settings?: Record<string, unknown>
}

export interface InputSchema {
  id: string
  title: string
  type: string
  param_type?: string
  input_kind?: string
  default: unknown
  min?: number
  max?: number
  step?: number
  options?: Array<string | number | boolean>
  tooltip?: string | null
  inline?: string | null
  group?: string | null
  display?: number | null
  confirm?: boolean | null
  active?: boolean | null
}

export interface Diagnostic {
  severity: string
  message: string
  line: number
  col: number
}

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

export interface SymbolsResponse {
  symbols: string[]
}

export interface SymbolMarketStat {
  symbol: string
  open_price?: number | null
  high_price?: number | null
  low_price?: number | null
  last_price?: number | null
  price_change_percent?: number | null
  quote_volume?: number | null
  volatility_percent?: number | null
  bid_price?: number | null
  ask_price?: number | null
  spread_percent?: number | null
  tick_size?: number | null
  min_notional?: number | null
}

export interface SymbolMarketStatsResponse {
  stats: SymbolMarketStat[]
}

export interface TimeframesResponse {
  timeframes: string[]
}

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
}

export interface FillDef {
  plot1_id: string
  plot2_id: string
  color: number
  title?: string | null
}

export interface CandlePlot {
  id: string
  title: string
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

export interface DataResponse {
  symbol: string
  timeframe: string
  bars: BarData[]
  syminfo?: Syminfo
}

export interface BarData {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface MarketTick {
  time: number
  price: number
  volume: number
}
