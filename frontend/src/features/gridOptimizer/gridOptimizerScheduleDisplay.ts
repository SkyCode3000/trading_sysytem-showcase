import type { OptimizerRunSummary, OptimizerSchedule } from '../../lib/api'

export type ActiveScheduleStatus = 'queued' | 'running' | 'canceling'

export const ACTIVE_SCHEDULE_STATUS_STYLES: Record<ActiveScheduleStatus, string> = {
  queued: 'border-[hsl(var(--tv-amber)/0.34)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]',
  running: 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
  canceling: 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
}

const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
}

export const getActiveScheduleStatus = (
  run: OptimizerRunSummary | null | undefined,
): ActiveScheduleStatus | null => {
  if (!run) return null
  if (run.status === 'queued' || run.status === 'running' || run.status === 'canceling') {
    return run.status
  }
  return null
}

export const formatScheduleCadence = (schedule: OptimizerSchedule) => {
  if (schedule.cadence.type === 'interval') {
    const everyMinutes = schedule.cadence.every_minutes
    if (everyMinutes % 60 === 0) {
      const hours = everyMinutes / 60
      return hours === 1 ? 'Every hour' : `Every ${hours} hours`
    }
    return `Every ${everyMinutes} min`
  }

  const time = `${String(schedule.cadence.hour).padStart(2, '0')}:${String(schedule.cadence.minute).padStart(2, '0')}`
  if (schedule.cadence.type === 'daily') {
    return `Daily - ${time}`
  }
  return `${schedule.cadence.weekdays.map((value) => WEEKDAY_LABELS[value] ?? value).join(', ')} - ${time}`
}

export const formatScheduleNextRun = (value?: number | null) => {
  if (!value) return 'Paused'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export const formatScheduleStageLabel = (stage?: string | null) => {
  switch (stage) {
    case 'resuming':
      return 'Restoring checkpoint'
    case 'compiling_strategy':
      return 'Preparing strategy'
    case 'building_parameter_grid':
      return 'Building parameter grid'
    case 'loading_market_data':
      return 'Loading market data'
    case 'warming_up_gpu':
      return 'Warming up GPU'
    case 'gpu_scanning':
      return 'Scanning on GPU'
    case 'cpu_scanning':
      return 'Scanning on CPU'
    case 'reranking_shortlist':
      return 'Re-ranking shortlist'
    case 'finalizing_results':
      return 'Finalizing results'
    default:
      return 'Working'
  }
}

export const formatActiveScheduleStatusLabel = (status: ActiveScheduleStatus) => {
  switch (status) {
    case 'queued':
      return 'Queued'
    case 'running':
      return 'Running'
    case 'canceling':
      return 'Canceling'
  }
}
