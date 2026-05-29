export type SystemMonitorCpuCore = {
  id: number
  usage_percent: number
}

export type SystemMonitorGpuInfo = {
  id: number
  name: string
  uuid?: string | null
  memory_total_bytes?: number | null
  power_limit_watts?: number | null
}

export type SystemMonitorGpuSample = {
  id: number
  utilization_percent?: number | null
  memory_utilization_percent?: number | null
  memory_used_bytes?: number | null
  memory_total_bytes?: number | null
  temperature_c?: number | null
  power_watts?: number | null
  power_limit_watts?: number | null
  fan_speed_percent?: number | null
}

export type SystemMonitorProjectProcess = {
  pid: number
  parent_pid?: number | null
  role: string
  name: string
  executable?: string | null
  cwd?: string | null
  command: string[]
  cpu_usage_percent: number
  memory_bytes: number
  virtual_memory_bytes: number
  disk_read_bytes: number
  disk_written_bytes: number
  total_disk_read_bytes: number
  total_disk_written_bytes: number
  start_time_secs: number
  run_time_secs: number
  status: string
}

export type SystemMonitorProjectTotals = {
  process_count: number
  cpu_usage_percent: number
  normalized_cpu_usage_percent: number
  memory_bytes: number
  virtual_memory_bytes: number
  disk_read_bytes: number
  disk_written_bytes: number
  total_disk_read_bytes: number
  total_disk_written_bytes: number
}

export type SystemMonitorSample = {
  timestamp: number
  uptime_secs: number
  cpu_usage_percent: number
  memory_used_bytes: number
  memory_total_bytes: number
  memory_available_bytes: number
  memory_usage_percent: number
  per_core: SystemMonitorCpuCore[]
  gpus: SystemMonitorGpuSample[]
  project_processes?: SystemMonitorProjectProcess[]
  project_totals?: SystemMonitorProjectTotals | null
}

export type SystemMonitorInfo = {
  platform: string
  os_version?: string | null
  kernel_version?: string | null
  host_name?: string | null
  architecture: string
  cpu_brand: string
  cpu_frequency_mhz?: number | null
  logical_core_count: number
  physical_core_count?: number | null
  total_memory_bytes: number
  gpu_backend?: string | null
  gpu_status: string
  gpu_error?: string | null
  gpus: SystemMonitorGpuInfo[]
}

export type SystemMonitorSnapshot = {
  info: SystemMonitorInfo
  latest?: SystemMonitorSample | null
  history: SystemMonitorSample[]
  interval_ms: number
  max_points: number
}
