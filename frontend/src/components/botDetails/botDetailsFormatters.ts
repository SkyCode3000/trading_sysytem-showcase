export const formatNumber = (value?: number | null, digits = 2) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

export const formatSignedNumber = (value?: number | null, digits = 2, suffix = '') => {
  if (value == null || !Number.isFinite(value)) return '--'
  const formatted = Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${formatted}${suffix}`
}

export const formatCompact = (value?: number | null) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

export const formatTime = (timestamp?: number | null) => {
  if (!timestamp || !Number.isFinite(timestamp)) return '--'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export const formatLogTime = (timestamp: number) =>
  new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(timestamp))

export const formatLogContext = (context: Record<string, unknown>) => {
  const text = JSON.stringify(context)
  if (!text || text === '{}') return ''
  return text.length > 160 ? `${text.slice(0, 160)}...` : text
}

export const statusBadgeClass = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (normalized === 'running') {
    return 'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]'
  }
  if (normalized === 'starting') {
    return 'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]'
  }
  if (normalized === 'error' || normalized === 'failed') {
    return 'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]'
  }
  return 'border-border/75 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground'
}

export const statusDotClass = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (normalized === 'running') return 'bg-[hsl(var(--tv-green))]'
  if (normalized === 'starting') return 'bg-[hsl(var(--tv-amber))]'
  if (normalized === 'error' || normalized === 'failed') return 'bg-[hsl(var(--tv-red))]'
  return 'bg-muted-foreground'
}

export const formatStatusLabel = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (!normalized) return 'Unknown'
  if (normalized === 'running') return 'Running'
  if (normalized === 'starting') return 'Starting'
  if (normalized === 'stopped') return 'Stopped'
  if (normalized === 'failed') return 'Failed'
  if (normalized === 'error') return 'Error'
  return status ?? 'Unknown'
}

export const logLevelClass = (level: string) => {
  const normalized = level.toLowerCase()
  if (normalized === 'error') return 'text-[hsl(var(--tv-red))]'
  if (normalized === 'warn' || normalized === 'warning') return 'text-[hsl(var(--tv-amber))]'
  return 'text-[hsl(var(--tv-green))]'
}
