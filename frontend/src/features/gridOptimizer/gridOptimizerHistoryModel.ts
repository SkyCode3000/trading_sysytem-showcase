export type QueueTiming = {
  position: number
  etaMs: number | null
}

export type StatusTone = {
  badge: string
  accent: string
}

export const STATUS_TONES: Record<string, StatusTone> = {
  queued: {
    badge: 'border-[hsl(var(--tv-amber)/0.36)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]',
    accent: 'from-[hsl(var(--tv-amber))] to-transparent',
  },
  running: {
    badge: 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
    accent: 'from-primary to-transparent',
  },
  canceling: {
    badge: 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]',
    accent: 'from-[hsl(var(--tv-amber)/0.9)] to-transparent',
  },
  completed: {
    badge: 'border-[hsl(var(--tv-green)/0.34)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    accent: 'from-[hsl(var(--tv-green))] to-transparent',
  },
  failed: {
    badge: 'border-[hsl(var(--tv-red)/0.36)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]',
    accent: 'from-[hsl(var(--tv-red))] to-transparent',
  },
  canceled: {
    badge: 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
    accent: 'from-[hsl(var(--tv-red)/0.82)] to-transparent',
  },
}

export const formatStatusLabel = (status: string) => {
  switch (status) {
    case 'queued':
      return 'Queued'
    case 'running':
      return 'Running'
    case 'canceling':
      return 'Canceling'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'canceled':
      return 'Canceled'
    default:
      return status
  }
}

export const formatStageLabel = (stage?: string | null) => {
  switch (stage) {
    case 'resuming':
      return 'Restoring checkpoint'
    case 'compiling_script':
      return 'Preparing script'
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
    case 'cpu_adaptive_scanning':
      return 'Adaptive CPU scan'
    case 'reranking_shortlist':
      return 'Re-ranking shortlist'
    case 'finalizing_results':
      return 'Finalizing results'
    default:
      return 'Working'
  }
}

export const formatTriggerSource = (triggerSource?: string | null) =>
  triggerSource === 'scheduled' ? 'Scheduled' : 'Manual'

export const formatTimestamp = (value: number | null | undefined) => {
  if (!value) return '--'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export const formatProgressPercent = (value: number | null) => {
  if (value == null || !Number.isFinite(value)) return '--'
  const percent = value * 100
  if (percent >= 10) return `${percent.toFixed(1)}%`
  if (percent >= 1) return `${percent.toFixed(2)}%`
  if (percent > 0) return `${percent.toFixed(3)}%`
  return '0.0%'
}
