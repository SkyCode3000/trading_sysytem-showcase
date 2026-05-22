import type { ReportRangeKey } from '../../lib/strategyReport'
import type { TranslationKey } from '../../i18n'

export const RANGE_OPTIONS: Array<{ key: ReportRangeKey; labelKey: TranslationKey }> = [
  { key: 'chart', labelKey: 'report.range.chart' },
  { key: '7d', labelKey: 'report.range.last7d' },
  { key: '30d', labelKey: 'report.range.last30d' },
  { key: '90d', labelKey: 'report.range.last90d' },
  { key: '365d', labelKey: 'report.range.last365d' },
  { key: 'all', labelKey: 'report.range.all' },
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
