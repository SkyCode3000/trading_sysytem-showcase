export interface ExtractInputsResponse {
  inputs: InputSchemaItem[]
  is_strategy: boolean
}

export type OptimizerExecutionMode = 'cpu' | 'cpu_adaptive' | 'gpu_fast' | 'gpu_full_parity'
export type OptimizerAdaptiveQualityPolicy = 'off' | 'auto' | 'verified'
export type OptimizerAdaptiveConfidence = 'unknown' | 'low' | 'medium' | 'high'
export type OptimizerAdaptiveRecommendation = 'accept' | 'increase_budget' | 'run_exact' | 'run_gpu_exact'
export type OptimizerStrategyHealthState = 'enabled' | 'reduced' | 'watchlist' | 'disabled'
export type OptimizerStrategyHealthWindowId = 'short' | 'mid' | 'long'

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
  adaptive_max_evals?: number
  adaptive_scout_evals?: number
  adaptive_seed?: number
  adaptive_quality?: OptimizerAdaptiveQualityPolicy
  adaptive_profile?: OptimizerAdaptiveProfile | null
}

export type ParamRangeOverride =
  | { min: number; max: number; step: number }
  | { options: unknown[] }

export type OptimizerGridPresetParamOverride =
  | { enabled: boolean; kind: 'numeric'; min: number; max: number; step: number; fixedValue?: number }
  | { enabled: boolean; kind: 'select'; options: Array<string | number | boolean> }
  | { enabled: boolean; kind: 'readonly' }

export interface GridOptimizeResponse {
  total_configs: number
  evaluated_configs?: number | null
  search_exhaustive?: boolean | null
  execution_time_ms: number
  input_schema: InputSchemaItem[]
  adaptive_diagnostics?: OptimizerAdaptiveDiagnostics | null
  results: GridResult[]
}

export interface OptimizerAdaptiveDiagnostics {
  total_input_combinations: number
  evaluated_input_combinations: number
  scout_input_combinations: number
  focused_input_combinations: number
  coverage_pct: number
  sort_by: string
  seed: number
  quality?: OptimizerAdaptiveQualityDiagnostics | null
  profile?: OptimizerAdaptiveProfileDiagnostics | null
  health?: OptimizerStrategyHealthDiagnostics | null
  metric_summaries: OptimizerAdaptiveMetricSummary[]
  top_parameters: OptimizerAdaptiveParameterInsight[]
}

export interface OptimizerAdaptiveQualityDiagnostics {
  policy: OptimizerAdaptiveQualityPolicy
  confidence: OptimizerAdaptiveConfidence
  recommendation: OptimizerAdaptiveRecommendation
  primary_score?: number | null
  best_adaptive_score?: number | null
  worst_adaptive_score?: number | null
  seed_stability_ratio?: number | null
  random_baseline_score?: number | null
  adaptive_vs_random_wins?: number | null
  adaptive_vs_random_trials?: number | null
  local_exact_score?: number | null
  local_exact_score_ratio?: number | null
  local_exact_input_combinations?: number | null
  budget_rounds?: Array<{
    max_evals: number
    scout_evals: number
    best_score: number
  }>
  reasons: string[]
}

export interface OptimizerStrategyHealthDiagnostics {
  score: number
  state: OptimizerStrategyHealthState
  performance_score: number
  stability_score: number
  confidence_score: number
  execution_score?: number | null
  regime_score?: number | null
  regime_label?: string | null
  regime_confidence?: number | null
  regime_features?: OptimizerStrategyRegimeDiagnostics | null
  fragility_penalty: number
  degradation_penalty: number
  best_score?: number | null
  score_p90?: number | null
  score_median?: number | null
  windows?: OptimizerStrategyHealthWindowsDiagnostics | null
  reasons?: string[]
}

export interface OptimizerStrategyHealthWindowsDiagnostics {
  candidate_count: number
  market_count: number
  weighted_score: number
  stability_ratio?: number | null
  regime_score?: number | null
  regime_label?: string | null
  regime_confidence?: number | null
  regime_features?: OptimizerStrategyRegimeDiagnostics | null
  degradation_penalty: number
  short?: OptimizerStrategyHealthWindowDiagnostics | null
  mid?: OptimizerStrategyHealthWindowDiagnostics | null
  long?: OptimizerStrategyHealthWindowDiagnostics | null
  reasons?: string[]
}

export interface OptimizerStrategyHealthWindowDiagnostics {
  id: OptimizerStrategyHealthWindowId
  label: string
  candidates: number
  markets: number
  min_bars: number
  max_bars: number
  health_score: number
  performance_score: number
  stability_score: number
  confidence_score: number
  execution_score?: number | null
  regime_score?: number | null
  regime_label?: string | null
  regime_confidence?: number | null
  regime_features?: OptimizerStrategyRegimeDiagnostics | null
  best_score?: number | null
  score_p90?: number | null
  score_median?: number | null
  trade_p90?: number | null
  drawdown_p90?: number | null
  reasons?: string[]
}

export interface OptimizerStrategyRegimeDiagnostics {
  label: string
  score: number
  confidence: number
  trend_strength: number
  directional_efficiency: number
  choppiness: number
  realized_volatility: number
  volatility_expansion: number
  range_stress: number
}

export interface OptimizerAdaptiveProfileDiagnostics {
  used: boolean
  compatible: boolean
  matched_parameters: number
  warmed_scout_input_combinations: number
  warmed_focused_input_combinations: number
  generated?: OptimizerAdaptiveProfile | null
  reasons?: string[]
}

export interface OptimizerAdaptiveProfile {
  version: number
  sort_by: string
  grid_signature: string
  input_schema_signature: string
  total_input_combinations: number
  source_evaluations: number
  best_score: number
  score_p90: number
  confidence_hint: OptimizerAdaptiveConfidence
  top_regions: OptimizerAdaptiveProfileRegion[]
  parameters: OptimizerAdaptiveProfileParameter[]
}

export interface OptimizerAdaptiveProfileRegion {
  inputs: unknown
  score: number
}

export interface OptimizerAdaptiveProfileParameter {
  id: string
  title: string
  param_type: string
  influence_score: number
  preferred_values: unknown[]
}

export interface OptimizerAdaptiveMetricSummary {
  id: string
  title: string
  samples: number
  min: number
  max: number
  mean: number
  median: number
  p10: number
  p90: number
}

export interface OptimizerAdaptiveParameterInsight {
  id: string
  title: string
  param_type: string
  sampled_values: number
  observations: number
  score_range: number
  best_value: unknown
  best_score: number
  worst_value: unknown
  worst_score: number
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

export interface OptimizerHealthSnapshotsResponse {
  snapshots: OptimizerHealthSnapshotSummary[]
}

export type OptimizerHealthPolicyActionMode = 'observe' | 'notify' | 'auto_control'

export interface OptimizerHealthPoliciesResponse {
  policies: OptimizerHealthPolicySummary[]
  actions: OptimizerHealthPolicyActionSummary[]
}

export interface OptimizerHealthPolicyUpsertRequest {
  schedule_id: string
  bot_id?: string | null
  enabled: boolean
  action_mode: OptimizerHealthPolicyActionMode
  start_threshold?: number
  stop_threshold?: number
  max_degradation?: number
  cooldown_minutes?: number
  close_position_on_disable?: boolean
  min_verification_score_ratio?: number
  min_verification_trades?: number
  min_regime_score?: number
}

export interface OptimizerHealthPolicySummary {
  id: string
  schedule_id: string
  bot_id?: string | null
  enabled: boolean
  action_mode: OptimizerHealthPolicyActionMode | string
  start_threshold: number
  stop_threshold: number
  max_degradation: number
  cooldown_minutes: number
  close_position_on_disable: boolean
  pre_start_verification: boolean
  min_verification_score_ratio: number
  min_verification_trades: number
  min_regime_score: number
  last_action?: string | null
  last_action_at?: number | null
  last_error?: string | null
  created_at: number
  updated_at: number
}

export interface OptimizerHealthPolicyActionSummary {
  id: string
  policy_id: string
  snapshot_id?: string | null
  schedule_id?: string | null
  bot_id?: string | null
  action_mode: OptimizerHealthPolicyActionMode | string
  action: string
  applied: boolean
  reason: string
  error?: string | null
  created_at: number
}

export interface OptimizerHealthSnapshotSummary {
  id: string
  run_id?: string | null
  schedule_id?: string | null
  strategy_key: string
  scope_key: string
  script_id?: string | null
  name?: string | null
  symbols: string[]
  timeframes: string[]
  execution_mode: OptimizerExecutionMode | string
  sort_by: string
  top_k: number
  health_score: number
  raw_health_state: OptimizerStrategyHealthState | string
  monitor_state: OptimizerStrategyHealthState | string
  previous_monitor_state?: OptimizerStrategyHealthState | string | null
  state_changed: boolean
  transition_reason?: string | null
  short_health?: number | null
  mid_health?: number | null
  long_health?: number | null
  weighted_window_score?: number | null
  stability_ratio?: number | null
  degradation_penalty: number
  fragility_penalty: number
  confidence_score: number
  performance_score: number
  stability_score: number
  execution_score?: number | null
  regime_score?: number | null
  regime_label?: string | null
  regime_confidence?: number | null
  best_result?: GridResult | null
  health?: OptimizerStrategyHealthDiagnostics | null
  adaptive_diagnostics?: OptimizerAdaptiveDiagnostics | null
  request_summary?: OptimizerRunRequestSummary | null
  reasons: string[]
  created_at: number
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
  script_id: string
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
  script_id: string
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
  script_id: string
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
