import type { ScriptResponse } from './scriptTypes'
import type { ScriptCompileStatus } from './scriptCompileTypes'

export interface TradingViewImportedScript {
  script_id: string
  script_name: string
  script_kind: string
  script_version: number
  script_created_at: number
  script_updated_at: number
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
  xlsx_parity_status?: string | null
  xlsx_parity_summary?: string | null
  xlsx_parity_message?: string | null
  xlsx_parity_target?: string | null
  xlsx_parity_checked_at?: number | null
  xlsx_parity_metrics?: Record<string, unknown> | null
  logs_parity_status?: string | null
  logs_parity_summary?: string | null
  logs_parity_message?: string | null
  logs_parity_target?: string | null
  logs_parity_checked_at?: number | null
  logs_parity_metrics?: Record<string, unknown> | null
  table_parity_status?: string | null
  table_parity_summary?: string | null
  table_parity_message?: string | null
  table_parity_target?: string | null
  table_parity_checked_at?: number | null
  table_parity_metrics?: Record<string, unknown> | null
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
  tv_golden_status?: string | null
  tv_golden_reason?: string | null
  tv_golden_runtime_message_code?: string | null
  tv_golden_runtime_message?: string | null
  tv_golden_checked_at?: number | null
  last_tv_run_session_id?: string | null
  golden_screenshot_artifact_url?: string | null
  local_screenshot_artifact_url?: string | null
  golden_report_artifact_url?: string | null
  local_report_artifact_url?: string | null
  bars_artifact_url?: string | null
  trades_artifact_url?: string | null
  table_data_artifact_url?: string | null
  local_table_data_artifact_url?: string | null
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
  | 'table_data'
  | 'local_table_data'
  | 'screenshot'
  | 'local_screenshot'

export interface TradingViewImportResponse {
  script: ScriptResponse
  source_metadata: TradingViewImportedScript
  queued_compile: boolean
}

export interface TradingViewImportUpsertEvent {
  item: TradingViewImportedScript
  queued_compile: boolean
  outcome: 'created' | 'updated' | 'unchanged' | string
}

export interface TradingViewImportsResponse {
  items: TradingViewImportedScript[]
  cursor_ms: number
}

export interface TradingViewRecheckImportsResponse {
  scope: 'all' | 'incorrect' | 'pending' | string
  script_type: 'strategy' | 'indicator' | 'library' | 'all' | string
  total_candidates: number
  queued_count: number
  concurrency: number
  items: ScriptCompileStatus[]
}
