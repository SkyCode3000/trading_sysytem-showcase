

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
