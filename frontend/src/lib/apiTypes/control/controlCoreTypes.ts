import type { StrategyPassportSummary } from './controlPassportTypes'



export type StrategyControlState =
  | 'blocked'
  | 'needs_compile'
  | 'preparing'
  | 'needs_optimization'
  | 'optimizing'
  | 'needs_health_scan'
  | 'stop_required'
  | 'watchlist'
  | 'running'
  | 'ready'
  | string

export type StrategyControlAction =
  | 'compile'
  | 'optimize'
  | 'enable_radar'
  | 'wait'
  | 'rescan'
  | 'verify_exact'
  | 'stop_bot'
  | 'start_bot'
  | 'create_bot'
  | 'monitor'
  | string

export interface StrategyControlSnapshot {
  script: StrategyControlScriptSummary
  passport: StrategyPassportSummary
  compile: StrategyControlCompileSummary
  latest_optimizer_run?: StrategyControlOptimizerRunSummary | null
  latest_health?: StrategyControlHealthSummary | null
  opportunity_radar: StrategyOpportunityRadarSummary
  schedules: StrategyControlScheduleSummary[]
  policies: StrategyControlPolicySummary[]
  bots: StrategyControlBotSummary[]
  actions: StrategyControlActionSummary[]
  decision: StrategyControlDecision
  updated_at: number
}

export interface StrategyControlBatchStatusRequest {
  script_ids: string[]
}

export interface StrategyControlBatchStatusItem {
  script_id: string
  snapshot?: StrategyControlSnapshot | null
  error?: string | null
}

export interface StrategyControlBatchStatusResponse {
  items: StrategyControlBatchStatusItem[]
}

export interface StrategyControlScriptSummary {
  id: string
  name: string
  kind: string
  version: number
  updated_at: number
}

export interface StrategyControlCompileSummary {
  status: string
  stage: string
  message?: string | null
  error?: string | null
  cuda_ready: boolean
  cuda_fast_ready: boolean
  updated_at: number
}

export interface StrategyControlOptimizerRunSummary {
  id: string
  name?: string | null
  trigger_source: string
  schedule_id?: string | null
  status: string
  request?: StrategyControlRequestSummary | null
  total_configs?: number | null
  processed_configs?: number | null
  progress?: number | null
  execution_time_ms?: number | null
  created_at: number
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
}

export interface StrategyControlRequestSummary {
  symbols: string[]
  timeframes: string[]
  execution_mode: string
  sort_by: string
  top_k: number
  param_count: number
}

export interface StrategyControlHealthSummary {
  id: string
  run_id?: string | null
  schedule_id?: string | null
  monitor_state: string
  raw_health_state: string
  health_score: number
  short_health?: number | null
  mid_health?: number | null
  long_health?: number | null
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
  reasons: string[]
  created_at: number
}

export interface StrategyOpportunityRadarSummary {
  enabled: boolean
  status: string
  label: string
  detail: string
  best_opportunity?: StrategyRadarOpportunitySummary | null
  schedule_id?: string | null
  run_id?: string | null
  next_run_at?: number | null
  last_run_at?: number | null
  last_error?: string | null
  action_mode?: string | null
  start_threshold?: number | null
  stop_threshold?: number | null
  requires_exact_verification: boolean
  last_action?: string | null
  last_action_at?: number | null
}

export interface StrategyRadarOpportunitySummary {
  symbol: string
  timeframe: string
  score: number
  score_metric: string
  health_score: number
  monitor_state: string
  total_return_pct: number
  net_profit: number
  num_trades: number
  win_rate: number
  max_drawdown_pct: number
  sharpe_ratio: number
  profit_factor: number
  inputs: StrategyRadarOpportunityInputSummary[]
}

export interface StrategyRadarOpportunityInputSummary {
  id: string
  value: string
}

export interface StrategyControlScheduleSummary {
  id: string
  name: string
  enabled: boolean
  next_run_at?: number | null
  last_run_at?: number | null
  last_error?: string | null
  is_opportunity_radar: boolean
  updated_at: number
}

export interface StrategyControlPolicySummary {
  id: string
  schedule_id: string
  bot_id?: string | null
  enabled: boolean
  action_mode: string
  start_threshold: number
  stop_threshold: number
  max_degradation: number
  pre_start_verification: boolean
  min_verification_score_ratio: number
  min_verification_trades: number
  min_regime_score?: number | null
  last_action?: string | null
  last_action_at?: number | null
  last_error?: string | null
}

export interface StrategyControlBotSummary {
  id: string
  status: string
  symbol: string
  timeframe: string
  mode: string
  updated_at: number
}

export interface StrategyControlDecision {
  state: StrategyControlState
  action: StrategyControlAction
  label: string
  reason: string
  blockers: string[]
  warnings: string[]
}

export interface StrategyControlActionSummary {
  id: string
  action: string
  requested_action: string
  outcome: string
  applied: boolean
  reason: string
  error?: string | null
  decision_state: string
  decision_action: string
  bot_id?: string | null
  optimizer_run_id?: string | null
  schedule_id?: string | null
  compile_job_id?: string | null
  created_at: number
}

export interface StrategyControlActionRequest {
  action?: StrategyControlAction | string
  bot_id?: string | null
}

export interface StrategyControlActionResponse {
  action: StrategyControlActionSummary
  snapshot: StrategyControlSnapshot
}

export interface StrategyControlObserverStatus {
  enabled: boolean
  interval_secs: number
  cooldown_minutes: number
  candidates_count: number
  recent_actions: StrategyControlActionSummary[]
}

export interface StrategyControlObserverCheckResponse {
  scanned: number
  recorded: number
  skipped: number
  failed: number
  actions: StrategyControlActionSummary[]
  errors: string[]
}

export type StrategyAutopilotDryRunStatus = StrategyControlObserverStatus

export type StrategyAutopilotDryRunScanResponse = StrategyControlObserverCheckResponse
