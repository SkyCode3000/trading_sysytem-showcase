import {
  TV_COLLECTOR_API_BASE_URL,
  type TradingViewCollectorSnapshot,
} from '../../../lib/api'

export const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

export const formatDateTime = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const formatStageLabel = (value?: string | null) => {
  if (!value) return 'No stage'
  return value.replace(/_/g, ' ')
}

export const formatShortStatus = (value?: string | null) => {
  if (!value) return 'n/a'
  return value.replace(/_/g, ' ')
}

export const normalizeDebugCheckStatus = (value?: string | null) => {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return 'not_run'
  if (normalized === 'completed') return 'pass'
  if (normalized === 'healthy') return 'pass'
  if (normalized === 'correct') return 'pass'
  if (normalized === 'ready') return 'pass'
  if (normalized === 'success') return 'pass'
  if (normalized === 'matched') return 'pass'
  if (normalized === 'ok') return 'pass'
  if (normalized === 'failed') return 'fail'
  if (normalized === 'incorrect') return 'fail'
  if (normalized === 'mismatch') return 'fail'
  if (normalized === 'diverged') return 'fail'
  if (normalized === 'warn') return 'warn'
  if (normalized === 'warning') return 'warn'
  if (normalized === 'queued') return 'pending'
  if (normalized === 'running') return 'pending'
  if (normalized === 'pending') return 'pending'
  if (normalized === 'not_run') return 'not_run'
  if (normalized === 'not_comparable') return 'not_comparable'
  if (normalized === 'not_applicable') return 'not_comparable'
  if (normalized === 'skipped') return 'not_comparable'
  return normalized
}

export const normalizeProviderMessage = (value?: string | null) => {
  if (!value) return 'n/a'
  const htmlIndex = value.search(/<!doctype|<html/i)
  const trimmed = htmlIndex >= 0 ? value.slice(0, htmlIndex) : value
  return trimmed.replace(/\s+$/g, '')
}

export const buildCollectorServiceMessage = (error?: unknown) =>
  error instanceof Error
    ? error.message
    : `Collector API unreachable at ${TV_COLLECTOR_API_BASE_URL}. Check that the service is running.`

export const isCollectorConnectivityError = (error: unknown) => {
  if (!(error instanceof Error)) return false
  const errorWithCode = error as Error & { code?: string }
  return (
    errorWithCode.code === 'COLLECTOR_API_UNREACHABLE' ||
    error.message.includes('Collector API') ||
    error.message.includes(TV_COLLECTOR_API_BASE_URL)
  )
}

export const formatCollectorMode = (value: boolean) => (value ? 'continuous' : 'single sweep')

export const formatCollectorVerificationMode = (value?: boolean) =>
  value ? 'collect + verify' : 'collect only'

export const formatCollectorScope = (snapshot: TradingViewCollectorSnapshot) => {
  const enabled: string[] = []
  if (snapshot.config.include_all_results) enabled.push('all')
  if (snapshot.config.include_strategies) enabled.push('strategies')
  if (snapshot.config.include_indicators) enabled.push('indicators')
  if (snapshot.config.include_libraries) enabled.push('libraries')
  return enabled.length > 0 ? enabled.join(' + ') : 'none'
}

export const formatCollectorSort = (snapshot: TradingViewCollectorSnapshot) => {
  if (snapshot.config.include_recent_sort && snapshot.config.include_default_sort) return 'recent + default'
  if (snapshot.config.include_recent_sort) return 'recent only'
  return 'default only'
}

export const formatDebugCheckLabel = (value?: string | null) => {
  const status = normalizeDebugCheckStatus(value)
  if (status === 'pass') return 'aligned'
  if (status === 'fail') return 'mismatch'
  if (status === 'warn') return 'warning'
  if (status === 'pending') return 'pending'
  if (status === 'not_comparable') return 'not comparable'
  if (status === 'not_run') return 'not run'
  return formatShortStatus(status)
}

export const formatRuntimeMs = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'n/a'
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`
  return `${value.toFixed(value >= 100 ? 0 : 1)}ms`
}
