import type { GridResult, InputSchemaItem, OptimizerAdaptiveQualityPolicy, OptimizerExecutionMode, OptimizerRelativeRange, ParamRangeOverride } from './optimizerBaseTypes'

import type { OptimizerAdaptiveDiagnostics, OptimizerAdaptiveProfile } from './optimizerAdaptiveTypes'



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
  adaptive_max_evals?: number
  adaptive_scout_evals?: number
  adaptive_seed?: number
  adaptive_quality?: OptimizerAdaptiveQualityPolicy
  adaptive_profile?: OptimizerAdaptiveProfile | null
}

export interface GridOptimizeResponse {
  total_configs: number
  evaluated_configs?: number | null
  search_exhaustive?: boolean | null
  execution_time_ms: number
  input_schema: InputSchemaItem[]
  adaptive_diagnostics?: OptimizerAdaptiveDiagnostics | null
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
