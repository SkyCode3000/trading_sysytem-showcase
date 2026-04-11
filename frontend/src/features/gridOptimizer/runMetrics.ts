import type { OptimizerRunSummary } from '../../lib/api'

export const computeRunProgressValue = (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => {
  if (typeof run.progress === 'number' && Number.isFinite(run.progress)) return run.progress
  if (typeof run.processed_configs === 'number' && typeof run.total_configs === 'number' && run.total_configs > 0) {
    return run.processed_configs / run.total_configs
  }
  return null
}

export const estimateRunSpeed = (
  run: Pick<OptimizerRunSummary, 'started_at' | 'processed_configs' | 'total_configs' | 'eta_ms'>,
  now: number
) => {
  if (
    typeof run.eta_ms === 'number' &&
    run.eta_ms > 0 &&
    typeof run.total_configs === 'number' &&
    typeof run.processed_configs === 'number' &&
    run.total_configs > run.processed_configs
  ) {
    return (run.total_configs - run.processed_configs) / (run.eta_ms / 1000)
  }
  if (!run.started_at || typeof run.processed_configs !== 'number' || run.processed_configs <= 0) return null
  const elapsedSeconds = Math.max(0.001, (now - run.started_at) / 1000)
  return run.processed_configs / elapsedSeconds
}

export const estimateRunningEtaMs = (run: OptimizerRunSummary, now: number) => {
  const speed = estimateRunSpeed(run, now)
  if (speed == null || typeof run.total_configs !== 'number' || typeof run.processed_configs !== 'number' || run.total_configs <= run.processed_configs) {
    return null
  }
  return ((run.total_configs - run.processed_configs) / speed) * 1000
}
