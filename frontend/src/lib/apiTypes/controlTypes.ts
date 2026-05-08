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

export interface StrategyCertificationStartRequest {
  force?: boolean
}

export interface StrategyCertificationResponse {
  job: StrategyCertificationJobSummary
  events: StrategyCertificationEventSummary[]
  snapshot: StrategyControlSnapshot
  artifact?: StrategyPassportArtifactSummary | null
}

export interface StrategyCertificationJobSummary {
  id: string
  script_id: string
  status: string
  stage: string
  stage_label: string
  message: string
  detail?: string | null
  progress: number
  stage_progress?: number | null
  current_optimizer_run_id?: string | null
  compile_job_id?: string | null
  error?: string | null
  created_at: number
  updated_at: number
  finished_at?: number | null
}

export interface StrategyCertificationEventSummary {
  id: string
  certification_job_id: string
  event_type: string
  status: string
  stage: string
  stage_label: string
  message: string
  detail?: string | null
  progress: number
  stage_progress?: number | null
  optimizer_run_id?: string | null
  compile_job_id?: string | null
  created_at: number
}

export interface StrategyPassportArtifactSummary {
  id: string
  script_id: string
  certification_job_id?: string | null
  artifact_key: string
  readiness_state: string
  trust_score: number
  risk_level: string
  code_checksum: string
  grid_hash?: string | null
  market_slots: number
  coverage_score: number
  confidence_score?: number | null
  created_at: number
}

export interface StrategyPassportArtifactListResponse {
  items: StrategyPassportArtifactSummary[]
}

export interface StrategyPassportArtifactDetailResponse {
  artifact: StrategyPassportArtifactSummary
  events: StrategyCertificationEventSummary[]
  evidence: unknown
  passport: unknown
  snapshot: unknown
}

export interface StrategyScoutResponse {
  scanned_at: number
  total_strategies: number
  scored: number
  shortlisted: number
  duplicate_families: number
  duplicate_hidden: number
  limit: number
  group_limit: number
  min_score: number
  include_duplicates: boolean
  groups: StrategyScoutGroup[]
  items: StrategyScoutCandidate[]
}

export interface StrategyScoutGroup {
  family_key: string
  size: number
  top_score: number
  average_score: number
  tier: string
  action: string
  tags: string[]
  representative_script_id: string
  representative_script_name: string
  representative_author_username?: string | null
  representative_detail_url?: string | null
  warning_count: number
  blocker_count: number
  repaint_flags: number
  security_calls: number
  sample_scripts: StrategyScoutGroupMember[]
}

export interface StrategyScoutGroupMember {
  script_id: string
  script_name: string
  score: number
  tier: string
  action: string
}

export interface StrategyScoutCandidate {
  script_id: string
  script_name: string
  script_version: number
  author_username?: string | null
  detail_url?: string | null
  trading_score: number
  system_fit_score: number
  score: number
  tier: string
  action: string
  family_key: string
  family_group_size: number
  exact_duplicate_count: number
  tags: string[]
  reasons: string[]
  warnings: string[]
  blockers: string[]
  features: StrategyScoutFeatures
  source: StrategyScoutSourceSummary
}

export interface StrategyScoutFeatures {
  lines: number
  inputs: number
  entry_calls: number
  exit_calls: number
  risk_controls: number
  indicator_count: number
  security_calls: number
  repaint_flags: number
}

export interface StrategyScoutSourceSummary {
  provider?: string | null
  likes_count?: number | null
  comments_count?: number | null
  views_count?: number | null
  downloads_count?: number | null
  engine_status?: string | null
  engine_stage?: string | null
  engine_debug_required: boolean
  tv_report_available: boolean
  tv_trades_available: boolean
  tv_golden_status?: string | null
  cpu_gpu_exact_parity_status?: string | null
  cpu_gpu_fast_parity_status?: string | null
  performance_status?: string | null
  cpu_runtime_ms?: number | null
  gpu_exact_runtime_ms?: number | null
  gpu_fast_runtime_ms?: number | null
}

export interface StrategyPassportSummary {
  key: string
  readiness_state: string
  readiness_label: string
  trust_score: number
  risk_level: string
  next_action: StrategyControlAction | string
  next_action_label: string
  reason: string
  blockers: string[]
  warnings: string[]
  stages: StrategyPassportStageSummary[]
  metrics: StrategyPassportMetricsSummary
  evidence: StrategyPassportEvidenceSummary
}

export interface StrategyPassportStageSummary {
  id: string
  label: string
  status: string
  detail: string
}

export interface StrategyPassportMetricsSummary {
  historical_health_score?: number | null
  forward_health_score?: number | null
  regime_match_score?: number | null
  drift_score?: number | null
  exact_verified: boolean
  linked_bots: number
  running_bots: number
}

export interface StrategyPassportEvidenceSummary {
  version: string
  health_formula: string
  artifact_key: string
  code_checksum: string
  script_version: number
  health_snapshot_id?: string | null
  optimizer_run_id?: string | null
  exact_run_id?: string | null
  grid_hash?: string | null
  symbols: string[]
  timeframes: string[]
  market_slots: number
  input_param_count?: number | null
  parameter_grid?: StrategyPassportGridParamSummary[]
  quality_signals?: StrategyPassportQualitySignalSummary[]
  validation_windows?: StrategyPassportValidationWindowSummary[]
  top_k?: number | null
  execution_mode?: string | null
  confidence_score?: number | null
  coverage_score: number
  stale: boolean
  stale_reasons: string[]
  gates: StrategyPassportEvidenceGateSummary[]
}

export interface StrategyPassportGridParamSummary {
  id: string
  label: string
  kind: string
  min?: number | null
  max?: number | null
  step?: number | null
  options: string[]
  points?: number | null
}

export interface StrategyPassportQualitySignalSummary {
  id: string
  label: string
  status: string
  score?: number | null
  detail: string
}

export interface StrategyPassportValidationWindowSummary {
  id: string
  label: string
  status: string
  score?: number | null
  markets?: number | null
  candidates?: number | null
  min_bars?: number | null
  max_bars?: number | null
  confidence_score?: number | null
  stability_score?: number | null
  execution_score?: number | null
  trade_p90?: number | null
  drawdown_p90?: number | null
  regime_label?: string | null
  detail: string
}

export interface StrategyPassportEvidenceGateSummary {
  id: string
  label: string
  status: string
  detail: string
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
