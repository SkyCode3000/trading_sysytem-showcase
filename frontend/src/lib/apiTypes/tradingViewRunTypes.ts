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
  script_id?: string | null
  script_name?: string | null
  script_kind?: string | null
  symbol: string
  timeframe: string
  stage: string
  require_auth: boolean
  allow_login: boolean
  headless: boolean
  output_dir?: string | null
  report_path?: string | null
  local_report_path?: string | null
  local_table_data_csv_path?: string | null
  bars_json_path?: string | null
  logs_csv_path?: string | null
  trades_xlsx_path?: string | null
  table_data_csv_path?: string | null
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
