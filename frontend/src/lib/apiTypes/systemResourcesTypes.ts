import type { SystemMonitorProjectProcess, SystemMonitorProjectTotals } from '../systemMonitor'

export type AdminDirectoryResource = {
  key: string
  label: string
  path: string
  exists: boolean
  size_bytes: number
  file_count: number
  directory_count: number
  error?: string | null
}

export type AdminDatabaseTableResource = {
  schema: string
  table: string
  total_size_bytes: number
  heap_size_bytes: number
  index_size_bytes: number
  live_rows: number
  dead_rows: number
}

export type AdminDatabaseResource = {
  database_name?: string | null
  total_size_bytes?: number | null
  table_count: number
  tables: AdminDatabaseTableResource[]
  error?: string | null
}

export type AdminResourceSnapshotResponse = {
  generated_at: string
  project_root?: string | null
  runtime_root: string
  scan_duration_ms: number
  project_processes?: SystemMonitorProjectProcess[]
  project_totals?: SystemMonitorProjectTotals | null
  directories: AdminDirectoryResource[]
  database: AdminDatabaseResource
}
