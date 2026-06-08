import type { OptimizerAdaptiveConfidence, OptimizerAdaptiveQualityPolicy, OptimizerAdaptiveRecommendation, OptimizerStrategyHealthState, OptimizerStrategyHealthWindowId } from './optimizerBaseTypes'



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
