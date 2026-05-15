import type { BacktestProgressEvent } from './appEventsSocket'
import { useAppStore } from '../store/appStore'

const clamp01 = (value: unknown, fallback = 0) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.min(1, value))
}

const SERVER_STAGE_WINDOWS: Record<string, [number, number]> = {
  market_data: [0.0, 0.12],
  metadata: [0.12, 0.16],
  engine_run: [0.16, 0.92],
  finalize: [0.92, 0.98],
  completed: [1.0, 1.0],
}

const SERVER_STAGE_LABELS: Record<string, string> = {
  market_data: 'Market data',
  metadata: 'Execution setup',
  engine_run: 'Engine run',
  finalize: 'Finalizing',
  completed: 'Completed',
}

const normalizedServerStageProgress = (event: BacktestProgressEvent) => {
  if (event.status === 'completed' || event.stage === 'completed') return 1
  const raw = clamp01(event.stage_progress ?? event.progress, 0)
  const [start, end] = SERVER_STAGE_WINDOWS[event.stage] ?? [0, 1]
  return start + raw * (end - start)
}

export const applyBacktestProgressEvent = (event: BacktestProgressEvent) => {
  const state = useAppStore.getState()
  const current = state.runProgress
  if (!current) return

  if (!event.client_run_id) {
    return
  }
  if (current.clientRunId && event.client_run_id !== current.clientRunId) {
    return
  }
  if (current.serverRunId && event.run_id !== current.serverRunId) {
    return
  }

  const now = Date.now()
  const serverStageProgress = normalizedServerStageProgress(event)
  const totalSteps = Math.max(1, current.totalSteps)
  const stepIndex = Math.max(0, current.step - 1)
  const nextOverall =
    event.status === 'completed'
      ? 100
      : Math.min(99, ((stepIndex + serverStageProgress) / totalSteps) * 100)
  const processedBars =
    typeof event.processed_bars === 'number' && Number.isFinite(event.processed_bars)
      ? event.processed_bars
      : current.processedBars ?? null
  const totalBars =
    typeof event.total_bars === 'number' && Number.isFinite(event.total_bars)
      ? event.total_bars
      : current.totalBars ?? current.barsCount ?? null
  const elapsedSec = Math.max(0.001, (now - current.updatedAt) / 1000)
  const barsDelta =
    processedBars !== null && typeof current.processedBars === 'number'
      ? processedBars - current.processedBars
      : null
  const speedBarsPerSec =
    barsDelta !== null && barsDelta > 0
      ? barsDelta / elapsedSec
      : current.speedBarsPerSec ?? null

  state.setRunProgress({
    ...current,
    serverRunId: event.run_id,
    stage: 'backtest',
    label: SERVER_STAGE_LABELS[event.stage] ?? 'Engine run',
    detail: event.message || SERVER_STAGE_LABELS[event.stage] || current.detail,
    progress: Math.max(current.progress, nextOverall),
    stageProgress: serverStageProgress,
    processedBars,
    totalBars,
    speedBarsPerSec,
    updatedAt: now,
  })
}
