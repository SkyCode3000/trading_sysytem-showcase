import type { OptimizerRelativeRange, OptimizerRunRequestSummary } from '../../lib/api'
import { formatDateTimeDisplay, toLocalDateInput } from './dateTime'

const formatLargeInteger = (value: bigint) => {
  if (value === 0n) return '0'
  const raw = value.toString()
  if (raw.length <= 15) return new Intl.NumberFormat('en-US').format(Number(raw))
  const exponent = raw.length - 1
  const mantissaDigits = raw.slice(0, 4)
  const decimal = mantissaDigits.slice(1).replace(/0+$/, '')
  const mantissa = decimal ? `${mantissaDigits[0]}.${decimal}` : mantissaDigits[0]
  return `${mantissa}e${exponent}`
}

export const formatPresetCount = (value: number | bigint) => {
  if (typeof value === 'bigint') return formatLargeInteger(value)
  if (!Number.isFinite(value)) return '--'
  if (value === 0) return '0'
  return new Intl.NumberFormat('en-US').format(Math.floor(value))
}

export const formatSignedMetric = (value: number | null | undefined, digits = 2, suffix = '') => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)}${suffix}`
}

export const formatWinRate = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  const normalized = value <= 1 ? value * 100 : value
  return `${normalized.toFixed(1)}%`
}

export const formatDurationMs = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '--'
  const totalSeconds = Math.round(value / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export const formatScheduleLookbackLabel = (lookback?: OptimizerRelativeRange | null) => {
  if (!lookback || !Number.isFinite(lookback.amount) || lookback.amount <= 0) return ''
  const suffix =
    lookback.unit === 'hour'
      ? 'h'
      : lookback.unit === 'day'
        ? 'd'
        : lookback.unit === 'week'
          ? 'w'
          : 'mo'
  return `Last ${lookback.amount}${suffix}`
}

export const formatDateRangeLabel = (
  range?: OptimizerRunRequestSummary['range'] | null,
  lookback?: OptimizerRunRequestSummary['lookback'] | null
) => {
  const lookbackLabel = formatScheduleLookbackLabel(lookback)
  if (lookbackLabel) return lookbackLabel
  if (!range?.from || !range?.to) return 'Open range'
  return `${formatDateTimeDisplay(toLocalDateInput(range.from))} - ${formatDateTimeDisplay(toLocalDateInput(range.to))}`
}

export const formatListLabel = (items: string[] | undefined, emptyLabel: string) => {
  if (!items || items.length === 0) return emptyLabel
  if (items.length <= 2) return items.join(', ')
  return `${items.slice(0, 2).join(', ')} +${items.length - 2}`
}
