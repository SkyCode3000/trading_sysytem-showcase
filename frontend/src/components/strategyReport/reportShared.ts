import type { TranslationKey } from '../../i18n'

export type MetricTone = 'default' | 'profit' | 'loss' | 'muted'
export type ColumnKey = 'all' | 'long' | 'short'
export type SectionKey = 'performance' | 'tradesAnalysis' | 'capitalEfficiency' | 'runups'
export type ReportTranslate = (
  key: TranslationKey,
  values?: Record<string, string | number>,
) => string

export type MetricCell = {
  primary: string
  secondary?: string | null
  tone?: MetricTone
}

export type ReportRow = {
  label: string
  cells: Partial<Record<ColumnKey, MetricCell>>
}

export const toneClassName: Record<MetricTone, string> = {
  default: 'text-foreground',
  profit: 'text-[hsl(var(--tv-green))]',
  loss: 'text-[hsl(var(--tv-red))]',
  muted: 'text-muted-foreground',
}

export const SECTION_TITLES: Record<SectionKey, string> = {
  performance: 'Performance',
  tradesAnalysis: 'Trades analysis',
  capitalEfficiency: 'Capital efficiency',
  runups: 'Run-ups and drawdowns',
}

export const getReportSectionTitle = (t: ReportTranslate, sectionKey: SectionKey) => {
  switch (sectionKey) {
    case 'performance':
      return t('report.section.performance')
    case 'tradesAnalysis':
      return t('report.section.tradesAnalysis')
    case 'capitalEfficiency':
      return t('report.section.capitalEfficiency')
    case 'runups':
      return t('report.section.runups')
    default:
      return SECTION_TITLES[sectionKey]
  }
}

export const formatNumber = (value: number, digits = 2) =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

export const formatSignedPercent = (value?: number | null, digits = 2) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  const sign = value > 0 ? '+' : value < 0 ? '' : ''
  return `${sign}${value.toFixed(digits)}%`
}

export const formatSignedNumber = (value?: number | null, digits = 2) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${formatNumber(Math.abs(value), digits)}`
}

export const formatDuration = (durationMs?: number | null) => {
  if (!Number.isFinite(durationMs) || (durationMs ?? 0) <= 0) return '--'
  const totalHours = Math.round(Number(durationMs) / (60 * 60 * 1000))
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  if (days >= 1) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  }
  return `${Math.max(1, totalHours)}h`
}

export const metricTone = (value?: number | null, positiveIsGood = true): MetricTone => {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'muted'
  if (Math.abs(value) <= 1e-9) return 'default'
  if (positiveIsGood) {
    return value > 0 ? 'profit' : 'loss'
  }
  return value > 0 ? 'loss' : 'profit'
}

export const emptyCell = (): MetricCell => ({ primary: '--', tone: 'muted' })

export const integerCell = (value?: number | null): MetricCell =>
  value === null || value === undefined || !Number.isFinite(value)
    ? emptyCell()
    : { primary: Math.round(value).toLocaleString('en-US'), tone: 'default' }

export const ratioCell = (value?: number | null, digits = 3): MetricCell =>
  value === null || value === undefined || !Number.isFinite(value)
    ? emptyCell()
    : { primary: value.toFixed(digits), tone: 'default' }

export const durationCell = (value?: number | null): MetricCell =>
  value === null || value === undefined || !Number.isFinite(value)
    ? emptyCell()
    : { primary: formatDuration(value), tone: 'default' }

export const percentCell = (
  value?: number | null,
  {
    digits = 2,
    positiveIsGood = true,
    secondary,
  }: { digits?: number; positiveIsGood?: boolean; secondary?: string | null } = {}
): MetricCell =>
  value === null || value === undefined || !Number.isFinite(value)
    ? emptyCell()
    : {
        primary: formatSignedPercent(value, digits),
        secondary,
        tone: metricTone(value, positiveIsGood),
      }

export const currencyCell = (
  value: number | null | undefined,
  currency: string,
  {
    percent,
    positiveIsGood = true,
    digits = 2,
  }: {
    percent?: number | null
    positiveIsGood?: boolean
    digits?: number
  } = {}
): MetricCell =>
  value === null || value === undefined || !Number.isFinite(value)
    ? emptyCell()
    : {
        primary: `${formatSignedNumber(value, digits)} ${currency}`,
        secondary:
          percent === null || percent === undefined || !Number.isFinite(percent)
            ? null
            : formatSignedPercent(percent, 2),
        tone: metricTone(value, positiveIsGood),
      }
