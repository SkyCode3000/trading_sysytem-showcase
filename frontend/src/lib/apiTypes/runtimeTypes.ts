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
  kind?: 'strategy' | 'indicator' | 'library' | string | null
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
