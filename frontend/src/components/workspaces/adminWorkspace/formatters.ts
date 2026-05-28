const shortDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const fullDateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

export function roleLabel(role: string) {
  return role.replace(/[_-]/g, ' ')
}

export function formatShortDate(value?: string | null) {
  if (!value) return 'n/a'
  return shortDateFormatter.format(new Date(value))
}

export function formatFullDate(value?: string | null) {
  if (!value) return 'n/a'
  return fullDateFormatter.format(new Date(value))
}

export function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`
}

export function formatDuration(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'n/a'
  if (value >= 1000) return `${(value / 1000).toFixed(1)} s`
  return `${Math.round(value)} ms`
}
