import type { GridResult, OptimizerExecutionMode, OptimizerStrategyHealthState } from './optimizerBaseTypes'

import type { OptimizerAdaptiveDiagnostics, OptimizerStrategyHealthDiagnostics } from './optimizerAdaptiveTypes'

import type { OptimizerRunRequestSummary } from './optimizerRunTypes'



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
