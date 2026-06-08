import type { StrategyControlAction, StrategyControlSnapshot } from './controlCoreTypes'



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
