export interface StrategyCompileArtifact {
  id: string
  label: string
  kind: string
  file_name: string
  download_url: string
  size_bytes: number
  kernel_flavor?: string | null
  entry_point?: string | null
  register_count?: number | null
  max_threads_per_block?: number | null
  variable_count?: number | null
  hist_depth?: number | null
  hist_slot_count?: number | null
  ta_state_doubles?: number | null
  metric_count?: number | null
}

export interface StrategyCompileStatus {
  job_id: string
  strategy_id: string
  strategy_name: string
  version: number
  status: string
  stage: string
  progress?: number | null
  message?: string | null
  ir_id?: string | null
  ir_hash?: string | null
  cuda_ready: boolean
  cuda_fast_ready: boolean
  cuda_supported?: boolean | null
  cuda_reason?: string | null
  cuda_fast_reason?: string | null
  artifacts: StrategyCompileArtifact[]
  created_at: number
  updated_at: number
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
}
