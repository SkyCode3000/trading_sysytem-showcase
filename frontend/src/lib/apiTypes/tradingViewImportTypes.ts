import type { ScriptResponse } from './scriptTypes'
import type { StrategyCompileStatus } from './strategyCompileTypes'

export interface TradingViewImportedStrategy {
  strategy_id: string
  strategy_name: string
  strategy_kind: string
  strategy_version: number
  strategy_created_at: number
  strategy_updated_at: number
  provider: string
  remote_name: string
  external_id: string
  detail_url: string
  chart_url?: string | null
  preview_image_url?: string | null
  script_id_part?: string | null
  version_maj?: number | null
  script_type?: string | null
  author_username?: string | null
  description?: string | null
  likes_count?: number | null
  comments_count?: number | null
  views_count?: number | null
  downloads_count?: number | null
  source_access?: string | null
  source_created_at?: number | null
  source_updated_at?: number | null
  stored_comments_count: number
  engine_last_status?: string | null
  engine_last_stage?: string | null
  engine_last_message?: string | null
  engine_last_error?: string | null
  engine_last_failure_at?: number | null
  engine_debug_required: boolean
  tv_parity_status?: string | null
  tv_parity_summary?: string | null
  tv_parity_message?: string | null
  tv_parity_target?: string | null
  tv_parity_checked_at?: number | null
  tv_parity_metrics?: Record<string, unknown> | null
  cpu_gpu_parity_status?: string | null
  cpu_gpu_parity_summary?: string | null
  cpu_gpu_parity_message?: string | null
  cpu_gpu_parity_checked_at?: number | null
  cpu_gpu_parity_metrics?: Record<string, unknown> | null
  cpu_gpu_exact_parity_status?: string | null
  cpu_gpu_exact_parity_summary?: string | null
  cpu_gpu_exact_parity_message?: string | null
  cpu_gpu_exact_parity_checked_at?: number | null
  cpu_gpu_exact_parity_metrics?: Record<string, unknown> | null
  cpu_gpu_fast_parity_status?: string | null
  cpu_gpu_fast_parity_summary?: string | null
  cpu_gpu_fast_parity_message?: string | null
  cpu_gpu_fast_parity_checked_at?: number | null
  cpu_gpu_fast_parity_metrics?: Record<string, unknown> | null
  performance_status?: string | null
  performance_summary?: string | null
  performance_message?: string | null
  performance_target?: string | null
  performance_checked_at?: number | null
  cpu_runtime_ms?: number | null
  gpu_exact_runtime_ms?: number | null
  gpu_fast_runtime_ms?: number | null
  last_tv_run_session_id?: string | null
  golden_screenshot_artifact_url?: string | null
  local_screenshot_artifact_url?: string | null
  golden_report_artifact_url?: string | null
  local_report_artifact_url?: string | null
  bars_artifact_url?: string | null
  trades_artifact_url?: string | null
  logs_artifact_url?: string | null
  metadata_created_at: number
  metadata_updated_at: number
}

export type TradingViewImportArtifactKind =
  | 'report'
  | 'local_report'
  | 'bars'
  | 'logs'
  | 'trades'
  | 'screenshot'
  | 'local_screenshot'

export interface TradingViewImportResponse {
  strategy: ScriptResponse
  source_metadata: TradingViewImportedStrategy
  queued_compile: boolean
}

export interface TradingViewImportUpsertEvent {
  item: TradingViewImportedStrategy
  queued_compile: boolean
  outcome: 'created' | 'updated' | 'unchanged' | string
}

export interface TradingViewImportsResponse {
  items: TradingViewImportedStrategy[]
  cursor_ms: number
}

export interface TradingViewRecheckImportsResponse {
  scope: 'all' | 'incorrect' | 'pending' | string
  total_candidates: number
  queued_count: number
  items: StrategyCompileStatus[]
}
