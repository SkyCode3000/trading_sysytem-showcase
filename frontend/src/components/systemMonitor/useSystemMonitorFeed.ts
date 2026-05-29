import { useEffect, useRef, useState } from 'react'
import { refreshAccessToken } from '../../lib/api'
import { authTokens } from '../../lib/authTokens'
import type { SystemMonitorSample, SystemMonitorSnapshot } from '../../lib/systemMonitor'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import {
  GRID_OPTIMIZER_SHOWCASE_GPU_ACTIVE_STORAGE_KEY,
  isGridOptimizerDemoModeEnabled,
} from '../../features/gridOptimizer/demoMode'

type SystemMonitorFeedState = {
  connected: boolean
  error: string | null
  snapshot: SystemMonitorSnapshot | null
  latest: SystemMonitorSample | null
  history: SystemMonitorSample[]
}

const DEFAULT_MAX_POINTS = 240
const DEMO_MONITOR_INTERVAL_MS = 900
const DEMO_MEMORY_TOTAL_BYTES = 64 * 1024 ** 3
const DEMO_GPU_MEMORY_TOTAL_BYTES = 24 * 1024 ** 3

const isShowcaseGpuActive = () =>
  typeof window !== 'undefined' &&
  window.localStorage.getItem(GRID_OPTIMIZER_SHOWCASE_GPU_ACTIVE_STORAGE_KEY) === '1'

const wave = (index: number, amplitude: number, period = 6) =>
  Math.sin(index / period) * amplitude

const buildDemoMonitorSample = (index: number): SystemMonitorSample => {
  const gpuActive = isShowcaseGpuActive()
  const gpuUtilization = gpuActive
    ? Math.max(90, Math.min(95, 92.5 + wave(index, 2.4, 2.6)))
    : Math.max(8, Math.min(22, 15 + wave(index, 5, 4.8)))
  const memoryUsage = gpuActive ? 63 + wave(index, 2.2, 5.5) : 46 + wave(index, 1.8, 7)
  const cpuUsage = gpuActive ? 41 + wave(index, 6, 4.2) : 18 + wave(index, 4.5, 5.6)
  const gpuMemoryUsage = gpuActive ? 72 + wave(index, 2.6, 4.4) : 28 + wave(index, 1.4, 6.5)
  const powerWatts = gpuActive ? 332 + wave(index, 12, 3.4) : 68 + wave(index, 9, 5)
  const apiCpu = gpuActive ? 18 + wave(index, 4.2, 3.8) : 7 + wave(index, 1.8, 4.6)
  const optimizerCpu = gpuActive ? 146 + wave(index, 12, 2.7) : 0.8 + wave(index, 0.3, 5.4)
  const renderCpu = gpuActive ? 4.5 + wave(index, 1.5, 3.1) : 2.5 + wave(index, 0.7, 4.2)
  const apiMemory = 910 * 1024 ** 2
  const optimizerMemory = gpuActive ? 4.8 * 1024 ** 3 : 780 * 1024 ** 2
  const renderMemory = 320 * 1024 ** 2
  const projectMemory = apiMemory + optimizerMemory + renderMemory
  const projectCpu = apiCpu + optimizerCpu + renderCpu

  return {
    timestamp: Date.now(),
    uptime_secs: 86_400 + index,
    cpu_usage_percent: cpuUsage,
    memory_used_bytes: Math.round(DEMO_MEMORY_TOTAL_BYTES * (memoryUsage / 100)),
    memory_total_bytes: DEMO_MEMORY_TOTAL_BYTES,
    memory_available_bytes: Math.round(DEMO_MEMORY_TOTAL_BYTES * (1 - memoryUsage / 100)),
    memory_usage_percent: memoryUsage,
    per_core: Array.from({ length: 16 }, (_, coreIndex) => ({
      id: coreIndex,
      usage_percent: Math.max(
        4,
        Math.min(92, cpuUsage + wave(index + coreIndex * 2, gpuActive ? 18 : 9, 3.2)),
      ),
    })),
    gpus: [
      {
        id: 0,
        utilization_percent: gpuUtilization,
        memory_utilization_percent: gpuMemoryUsage,
        memory_used_bytes: Math.round(DEMO_GPU_MEMORY_TOTAL_BYTES * (gpuMemoryUsage / 100)),
        memory_total_bytes: DEMO_GPU_MEMORY_TOTAL_BYTES,
        temperature_c: gpuActive ? 71 + wave(index, 2.1, 4.2) : 48 + wave(index, 1.4, 6.4),
        power_watts: powerWatts,
        power_limit_watts: 450,
        fan_speed_percent: gpuActive ? Math.round(67 + wave(index, 5, 3.8)) : Math.round(28 + wave(index, 3, 6)),
      },
    ],
    project_processes: [
      {
        pid: 8512,
        parent_pid: null,
        role: 'api',
        name: 'pine-api.exe',
        executable: 'D:\\PROJECTS\\pine_1\\backend\\target\\debug\\pine-api.exe',
        cwd: 'D:\\PROJECTS\\pine_1',
        command: ['pine-api.exe'],
        cpu_usage_percent: apiCpu,
        memory_bytes: Math.round(apiMemory),
        virtual_memory_bytes: Math.round(apiMemory * 1.8),
        disk_read_bytes: 128 * 1024,
        disk_written_bytes: 64 * 1024,
        total_disk_read_bytes: 2.4 * 1024 ** 3,
        total_disk_written_bytes: 680 * 1024 ** 2,
        start_time_secs: Math.floor(Date.now() / 1000) - 86_400,
        run_time_secs: 86_400 + index,
        status: 'Run',
      },
      {
        pid: 11244,
        parent_pid: 8512,
        role: 'optimizer_worker',
        name: 'pine-api.exe',
        executable: 'D:\\PROJECTS\\pine_1\\backend\\target\\debug\\pine-api.exe',
        cwd: 'D:\\PROJECTS\\pine_1',
        command: ['pine-api.exe', '--optimizer-worker'],
        cpu_usage_percent: optimizerCpu,
        memory_bytes: Math.round(optimizerMemory),
        virtual_memory_bytes: Math.round(optimizerMemory * 1.6),
        disk_read_bytes: gpuActive ? 18 * 1024 ** 2 : 2 * 1024 ** 2,
        disk_written_bytes: gpuActive ? 9 * 1024 ** 2 : 512 * 1024,
        total_disk_read_bytes: 18 * 1024 ** 3,
        total_disk_written_bytes: 6.2 * 1024 ** 3,
        start_time_secs: Math.floor(Date.now() / 1000) - 740,
        run_time_secs: 740 + index,
        status: 'Run',
      },
      {
        pid: 12980,
        parent_pid: 8512,
        role: 'chart_render_worker',
        name: 'node.exe',
        executable: 'C:\\Program Files\\nodejs\\node.exe',
        cwd: 'D:\\PROJECTS\\pine_1\\tools\\chart-render',
        command: ['node.exe', 'render_chart_worker.mjs'],
        cpu_usage_percent: renderCpu,
        memory_bytes: Math.round(renderMemory),
        virtual_memory_bytes: Math.round(renderMemory * 2.1),
        disk_read_bytes: 2 * 1024 ** 2,
        disk_written_bytes: 4 * 1024 ** 2,
        total_disk_read_bytes: 420 * 1024 ** 2,
        total_disk_written_bytes: 980 * 1024 ** 2,
        start_time_secs: Math.floor(Date.now() / 1000) - 3600,
        run_time_secs: 3600 + index,
        status: 'Run',
      },
    ],
    project_totals: {
      process_count: 3,
      cpu_usage_percent: projectCpu,
      normalized_cpu_usage_percent: projectCpu / 16,
      memory_bytes: Math.round(projectMemory),
      virtual_memory_bytes: Math.round(projectMemory * 1.8),
      disk_read_bytes: Math.round((gpuActive ? 20 : 4) * 1024 ** 2),
      disk_written_bytes: Math.round((gpuActive ? 13 : 1) * 1024 ** 2),
      total_disk_read_bytes: Math.round(20.8 * 1024 ** 3),
      total_disk_written_bytes: Math.round(7.8 * 1024 ** 3),
    },
  }
}

const buildDemoMonitorSnapshot = (sampleIndex: number): SystemMonitorSnapshot => {
  const history = Array.from({ length: 36 }, (_, offset) =>
    buildDemoMonitorSample(sampleIndex - 35 + offset)
  )
  return {
    info: {
      platform: 'windows',
      os_version: 'Windows 11 Pro',
      kernel_version: null,
      host_name: 'demo-workstation',
      architecture: 'x86_64',
      cpu_brand: 'AMD Ryzen Threadripper PRO',
      cpu_frequency_mhz: 4200,
      logical_core_count: 16,
      physical_core_count: 8,
      total_memory_bytes: DEMO_MEMORY_TOTAL_BYTES,
      gpu_backend: 'NVML',
      gpu_status: 'ok',
      gpus: [
        {
          id: 0,
          name: 'NVIDIA RTX demo accelerator',
          uuid: 'GPU-DEMO-INVESTOR-SCAN',
          memory_total_bytes: DEMO_GPU_MEMORY_TOTAL_BYTES,
          power_limit_watts: 450,
        },
      ],
    },
    latest: history.at(-1) ?? null,
    history,
    interval_ms: DEMO_MONITOR_INTERVAL_MS,
    max_points: DEFAULT_MAX_POINTS,
  }
}

export function useSystemMonitorFeed(): SystemMonitorFeedState {
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<SystemMonitorSnapshot | null>(null)
  const [latest, setLatest] = useState<SystemMonitorSample | null>(null)
  const [history, setHistory] = useState<SystemMonitorSample[]>([])
  const maxPointsRef = useRef(DEFAULT_MAX_POINTS)

  useEffect(() => {
    let cancelled = false

    if (isGridOptimizerDemoModeEnabled()) {
      let sampleIndex = 36
      const initialSnapshot = buildDemoMonitorSnapshot(sampleIndex)
      maxPointsRef.current = initialSnapshot.max_points || DEFAULT_MAX_POINTS
      setConnected(true)
      setSnapshot(initialSnapshot)
      setLatest(initialSnapshot.latest ?? null)
      setHistory(initialSnapshot.history)
      setError(null)

      const timer = window.setInterval(() => {
        if (cancelled) return
        sampleIndex += 1
        const sample = buildDemoMonitorSample(sampleIndex)
        setLatest(sample)
        setHistory((prev) => {
          const next = [...prev, sample]
          const overflow = next.length - maxPointsRef.current
          return overflow > 0 ? next.slice(overflow) : next
        })
      }, DEMO_MONITOR_INTERVAL_MS)

      return () => {
        cancelled = true
        window.clearInterval(timer)
      }
    }

    const subscribe = async () => {
      await refreshAccessToken().catch(() => null)
      if (cancelled) return
      gatewaySocket.subscribeSystemMonitor(
        () => authTokens.getAccessToken(),
        {
          onOpen: () => {
            if (!cancelled) {
              setConnected(true)
            }
          },
          onClose: () => {
            if (!cancelled) {
              setConnected(false)
            }
          },
          onError: (message) => {
            if (!cancelled) {
              setError(message)
            }
          },
          onSnapshot: (nextSnapshot) => {
            if (cancelled) return
            maxPointsRef.current = nextSnapshot.max_points || DEFAULT_MAX_POINTS
            setSnapshot(nextSnapshot)
            setLatest(nextSnapshot.latest ?? nextSnapshot.history.at(-1) ?? null)
            setHistory(nextSnapshot.history ?? [])
            setError(null)
          },
          onUpdate: (sample) => {
            if (cancelled) return
            setLatest(sample)
            setHistory((prev) => {
              const next = prev.length > 0 && prev[prev.length - 1]?.timestamp === sample.timestamp
                ? [...prev.slice(0, -1), sample]
                : [...prev, sample]
              const overflow = next.length - maxPointsRef.current
              return overflow > 0 ? next.slice(overflow) : next
            })
          },
        }
      )
    }

    void subscribe()

    return () => {
      cancelled = true
      gatewaySocket.unsubscribeSystemMonitor()
    }
  }, [])

  return { connected, error, snapshot, latest, history }
}
