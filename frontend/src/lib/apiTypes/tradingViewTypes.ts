import type { ScriptResponse } from './scriptTypes'
import type { StrategyCompileStatus } from './strategyCompileTypes'

export interface TradingViewSearchItem {
  external_id: string
  uuid?: string | null
  name: string
  author_username?: string | null
  description?: string | null
  detail_url: string
  chart_url?: string | null
  preview_image_url?: string | null
  script_type?: string | null
  script_access?: string | null
  script_id_part?: string | null
  version?: string | null
  likes_count?: number | null
  comments_count?: number | null
  views_count?: number | null
  source_created_at?: number | null
  source_updated_at?: number | null
  raw_search_item: Record<string, unknown>
}

export interface TradingViewSearchResponse {
  search_url: string
  pages_scanned: number
  query?: string | null
  script_type: string
  total_results: number
  total_available_results?: number | null
  total_available_pages?: number | null
  items: TradingViewSearchItem[]
}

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

export interface TradingViewCollectorConfig {
  include_all_results: boolean
  include_strategies: boolean
  include_indicators: boolean
  include_libraries: boolean
  include_recent_sort: boolean
  include_default_sort: boolean
  queue_compile_after_import: boolean
  pages_per_feed: number
  continuous: boolean
  request_delay_ms: number
  cycle_delay_ms: number
}

export interface TradingViewCollectorLogEntry {
  timestamp: number
  level: string
  message: string
}

export interface TradingViewRunArtifact {
  kind: string
  file_name: string
  path: string
  download_url: string
  content_type: string
  size_bytes: number
}

export interface TradingViewRunLogEntry {
  timestamp: number
  level: string
  message: string
}

export interface TradingViewRunSnapshot {
  session_id: string
  status: 'idle' | 'running' | 'stopping' | 'stopped' | 'completed' | 'failed' | string
  stop_requested: boolean
  strategy_id?: string | null
  strategy_name?: string | null
  strategy_kind?: string | null
  symbol: string
  timeframe: string
  stage: string
  require_auth: boolean
  allow_login: boolean
  headless: boolean
  output_dir?: string | null
  report_path?: string | null
  local_report_path?: string | null
  bars_json_path?: string | null
  logs_csv_path?: string | null
  trades_xlsx_path?: string | null
  screenshot_path?: string | null
  golden_screenshot_path?: string | null
  local_screenshot_path?: string | null
  artifacts: TradingViewRunArtifact[]
  started_at?: number | null
  updated_at: number
  finished_at?: number | null
  exit_code?: number | null
  last_error?: string | null
  recent_logs: TradingViewRunLogEntry[]
}

export interface TradingViewRunStatusResponse {
  snapshot: TradingViewRunSnapshot
}

export interface TradingViewCollectorSnapshot {
  session_id: string
  status: 'idle' | 'running' | 'stopping' | 'stopped' | 'completed' | 'failed' | string
  stop_requested: boolean
  config: TradingViewCollectorConfig
  cycle_index: number
  feeds_started: number
  feeds_completed: number
  pages_scanned: number
  results_seen: number
  imported_count: number
  updated_count: number
  queued_compile_count: number
  skipped_existing_count: number
  duplicate_count: number
  ignored_count: number
  failed_import_count: number
  current_phase: string
  current_query?: string | null
  current_script_type?: string | null
  current_sort?: string | null
  current_page?: number | null
  current_url?: string | null
  current_item_name?: string | null
  current_item_kind?: string | null
  started_at?: number | null
  updated_at: number
  finished_at?: number | null
  last_error?: string | null
  recent_logs: TradingViewCollectorLogEntry[]
}

export interface TradingViewCollectorStatusResponse {
  snapshot: TradingViewCollectorSnapshot
  cursor_ms?: number
  import_updates?: TradingViewImportedStrategy[]
  ignored_updates?: TradingViewIgnoredAttempt[]
}

export interface TradingViewCollectorServiceSnapshot {
  state: 'offline' | 'starting' | 'online' | 'external' | string
  reachable: boolean
  launched_by_app: boolean
  pid?: number | null
  started_at?: number | null
  service_url: string
  executable_path?: string | null
  last_error?: string | null
}

export interface TradingViewCollectorServiceStatusResponse {
  snapshot: TradingViewCollectorServiceSnapshot
}

export interface TradingViewImportUpsertEvent {
  item: TradingViewImportedStrategy
  queued_compile: boolean
  outcome: 'created' | 'updated' | 'unchanged' | string
}

export interface TradingViewIgnoredAttempt {
  provider: string
  external_id: string
  remote_name: string
  detail_url: string
  script_type?: string | null
  author_username?: string | null
  status_code?: number | null
  reason: string
  last_session_id?: string | null
  last_cycle_index?: number | null
  last_feed_script_type?: string | null
  last_sort?: string | null
  last_page?: number | null
  occurrence_count: number
  first_seen_at: number
  last_seen_at: number
  created_at: number
  updated_at: number
}

export interface TradingViewIgnoredAttemptUpsertEvent {
  item: TradingViewIgnoredAttempt
}

export interface TradingViewImportsResponse {
  items: TradingViewImportedStrategy[]
  cursor_ms: number
}

export interface TradingViewIgnoredAttemptsResponse {
  items: TradingViewIgnoredAttempt[]
}

export interface TradingViewRecheckImportsResponse {
  scope: 'all' | 'incorrect' | 'pending' | string
  total_candidates: number
  queued_count: number
  items: StrategyCompileStatus[]
}

export interface TradingViewStoredComment {
  strategy_id: string
  provider: string
  comment_id: number
  parent_comment_id?: number | null
  root_comment_id: number
  depth: number
  body_text: string
  source_created_at: number
  editable_until?: number | null
  likes_count?: number | null
  user_vote?: number | null
  author_external_id?: number | null
  author_username?: string | null
  author_avatar_url?: string | null
  is_hidden: boolean
  platform?: string | null
  platform_link_url?: string | null
  platform_link_text?: string | null
  sort_index: number
}

export interface TradingViewCommentsResponse {
  strategy_id: string
  total_comments: number
  items: TradingViewStoredComment[]
}
