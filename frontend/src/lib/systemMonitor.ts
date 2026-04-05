export type SystemMonitorCpuCore = {
  id: number
  usage_percent: number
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
}

export type SystemMonitorSnapshot = {
  info: SystemMonitorInfo
  latest?: SystemMonitorSample | null
  history: SystemMonitorSample[]
  interval_ms: number
  max_points: number
}
