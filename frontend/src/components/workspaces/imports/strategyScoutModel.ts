import type { StrategyScoutResponse } from '../../../lib/api'
import { formatShortStatus } from './formatters'

export type StrategyScoutTone = 'prime' | 'candidate' | 'probe' | 'reject'

export const strategyScoutToneClassName: Record<StrategyScoutTone, string> = {
  prime:
    'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]',
  candidate:
    'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]',
  probe:
    'border-[hsl(var(--tv-amber)/0.30)] bg-[hsl(var(--tv-amber)/0.10)] text-[hsl(var(--tv-amber))]',
  reject:
    'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] text-destructive',
}

export const resolveStrategyScoutTone = (tier: string): StrategyScoutTone => {
  if (tier === 'prime') return 'prime'
  if (tier === 'candidate') return 'candidate'
  if (tier === 'probe') return 'probe'
  return 'reject'
}

export const formatStrategyScoutAction = (action: string) => {
  switch (action) {
    case 'run_probe':
      return 'Probe'
    case 'queue_compile':
      return 'Compile'
    case 'fix_compile':
      return 'Fix compile'
    case 'prepare_artifacts':
      return 'Prepare'
    case 'skip':
      return 'Skip'
    case 'review':
      return 'Review'
    default:
      return formatShortStatus(action)
  }
}

export const buildStrategyScoutStats = (result: StrategyScoutResponse | null) => ({
  total: result?.total_strategies ?? 0,
  scored: result?.scored ?? 0,
  shortlisted: result?.shortlisted ?? 0,
  families: result?.duplicate_families ?? 0,
  shownGroups: result?.groups.length ?? 0,
  hidden: result?.duplicate_hidden ?? 0,
})
