export type RunLoadingUi = {
  label: string
  detail: string
  progress: number
  elapsedSec: number
  barsLabel: string
}

const EMPTY_LOADING_UI: RunLoadingUi = {
  label: '',
  detail: '',
  progress: 0,
  elapsedSec: 0,
  barsLabel: '',
}

export const buildRunLoadingUi = ({
  isLoading,
  now,
  runBarsCount,
  runStartedAt,
}: {
  isLoading: boolean
  now: number
  runBarsCount: number | null
  runStartedAt: number | null
}): RunLoadingUi => {
  if (!isLoading) return EMPTY_LOADING_UI

  const startedAt = runStartedAt ?? now
  const elapsedMs = Math.max(0, now - startedAt)
  const elapsedSec = elapsedMs / 1000
  const expectedMs = 45000
  const softCap = 96
  const rawProgress = expectedMs > 0 ? (elapsedMs / expectedMs) * softCap : 0

  return {
    label: 'Full recalculate',
    detail: 'Running full recalculate on loaded history...',
    progress: Math.max(6, Math.min(softCap, rawProgress)),
    elapsedSec,
    barsLabel: typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : '',
  }
}
