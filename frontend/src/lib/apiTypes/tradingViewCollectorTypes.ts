import type { TradingViewIgnoredAttempt } from './tradingViewIgnoredTypes'
import type { TradingViewImportedStrategy } from './tradingViewImportTypes'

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
