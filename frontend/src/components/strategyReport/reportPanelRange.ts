import type { ReportRangeKey } from '../../lib/strategyReport'

export const RANGE_OPTIONS: Array<{ key: ReportRangeKey; label: string }> = [
  { key: 'chart', label: 'Range from chart' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: '365d', label: 'Last 365 days' },
  { key: 'all', label: 'Entire history' },
]

export const normalizeTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

export const formatDateInputValue = (value?: number | null) => {
  const normalized = normalizeTimeMs(value)
  if (!normalized) return ''
  const date = new Date(normalized)
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const parseDateInputRange = (draft: { from: string; to: string }) => {
  if (!draft.from || !draft.to) return null
  const from = new Date(`${draft.from}T00:00:00`).getTime()
  const to = new Date(`${draft.to}T23:59:59.999`).getTime()
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null
  return from <= to ? { from, to } : { from: to, to: from }
}
