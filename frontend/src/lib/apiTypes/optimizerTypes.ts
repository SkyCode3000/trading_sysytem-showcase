export interface ExtractInputsResponse {
  inputs: InputSchemaItem[]
  is_strategy: boolean
}

export type OptimizerExecutionMode = 'cpu' | 'gpu_fast' | 'gpu_full_parity'

export type OptimizerRelativeRangeUnit = 'hour' | 'day' | 'week' | 'month'

export interface OptimizerRelativeRange {
  amount: number
  unit: OptimizerRelativeRangeUnit
}

export interface GridOptimizeRequest {
  script_id?: string
  code: string
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number }
  lookback?: OptimizerRelativeRange | null
  param_overrides?: Record<string, ParamRangeOverride>
  top_k?: number
  sort_by?: string
  execution_mode?: OptimizerExecutionMode
}

export type ParamRangeOverride =
  | { min: number; max: number; step: number }
  | { options: unknown[] }

export type OptimizerGridPresetParamOverride =
  | { enabled: boolean; kind: 'numeric'; min: number; max: number; step: number }
  | { enabled: boolean; kind: 'select'; options: Array<string | number | boolean> }
  | { enabled: boolean; kind: 'readonly' }

export interface GridOptimizeResponse {
  total_configs: number
  execution_time_ms: number
  input_schema: InputSchemaItem[]
  results: GridResult[]
}

export interface OptimizerRunRequest extends GridOptimizeRequest {
  name?: string
}

export interface OptimizerRunResponse {
  run_id: string
  status: string
  queued_at: number
}

export interface OptimizerRunRequestSummary {
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number } | null
  lookback?: OptimizerRelativeRange | null
  execution_mode: OptimizerExecutionMode | string
  sort_by: string
  top_k: number
  param_count: number
}

export interface OptimizerRunResultSummary {
  symbol?: string | null
  timeframe?: string | null
  net_profit?: number | null
  total_return_pct?: number | null
  win_rate?: number | null
  max_drawdown_pct?: number | null
}

export interface OptimizerRunSummary {
  id: string
  name?: string | null
  trigger_source: 'manual' | 'scheduled' | string
  schedule_id?: string | null
  status: string
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
  request_summary?: OptimizerRunRequestSummary | null
  result_summary?: OptimizerRunResultSummary | null
  error?: string | null
  queue_position?: number | null
  eta_ms?: number | null
  total_configs?: number | null
  processed_configs?: number | null
  progress?: number | null
  execution_time_ms?: number | null
  created_at: number
  queued_at: number
  started_at?: number | null
  finished_at?: number | null
}

export interface OptimizerRunsResponse {
  runs: OptimizerRunSummary[]
}

export interface OptimizerRunDetailResponse {
  id: string
  name?: string | null
  trigger_source: 'manual' | 'scheduled' | string
  schedule_id?: string | null
  status: string
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
  request: GridOptimizeRequest
  request_summary?: OptimizerRunRequestSummary | null
  result?: GridOptimizeResponse | null
  result_summary?: OptimizerRunResultSummary | null
  partial_results?: GridResult[] | null
  queue_position?: number | null
  eta_ms?: number | null
  total_configs?: number | null
  processed_configs?: number | null
  progress?: number | null
  execution_time_ms?: number | null
  created_at: number
  queued_at: number
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
}

export interface OptimizerGridPreset {
  id: string
  strategy_id: string
  name: string
  param_overrides: Record<string, OptimizerGridPresetParamOverride>
  scope: OptimizerGridPresetScope
  created_at: number
  updated_at: number
}

export interface OptimizerGridPresetListResponse {
  presets: OptimizerGridPreset[]
}

export interface OptimizerGridPresetScope {
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number } | null
  lookback?: OptimizerRelativeRange | null
  execution_mode: OptimizerExecutionMode | string
  sort_by: string
  top_k: number
}

export type OptimizerScheduleCadence =
  | { type: 'interval'; every_minutes: number }
  | { type: 'daily'; hour: number; minute: number }
  | { type: 'weekly'; weekdays: number[]; hour: number; minute: number }

export interface OptimizerSchedule {
  id: string
  strategy_id: string
  name: string
  enabled: boolean
  timezone: string
  cadence: OptimizerScheduleCadence
  request: GridOptimizeRequest
  request_summary: OptimizerRunRequestSummary
  next_run_at?: number | null
  last_run_at?: number | null
  last_error?: string | null
  created_at: number
  updated_at: number
}

export interface OptimizerScheduleListResponse {
  schedules: OptimizerSchedule[]
}

export interface OptimizerScheduleUpsertRequest {
  strategy_id: string
  name: string
  enabled: boolean
  timezone: string
  cadence: OptimizerScheduleCadence
  request: GridOptimizeRequest
}

export interface InputSchemaItem {
  id: string
  title: string
  param_type: string
  input_kind?: string
  default_value: unknown
  min?: number
  max?: number
  step?: number
  options?: Array<string | number | boolean>
}

export interface GridResult {
  symbol: string
  timeframe: string
  inputs: Record<string, unknown>
  net_profit: number
  total_return_pct: number
  num_trades: number
  win_rate: number
  max_drawdown_pct: number
  sharpe_ratio: number
  profit_factor: number
}

// в”Ђв”Ђв”Ђ Sandbox в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
