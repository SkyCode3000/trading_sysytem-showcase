import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-react'
import {
  TV_COLLECTOR_API_BASE_URL,
  type StrategyCompileStatus,
  type TradingViewCollectorServiceSnapshot,
  type TradingViewCollectorSnapshot,
  type TradingViewIgnoredAttempt,
  type TradingViewImportedStrategy,
  type TradingViewRunSnapshot,
} from '../../../lib/api'

export type ImportsWorkspaceTab = 'debug' | 'collector'
export type HealthFilter = 'all' | 'needs-debug' | 'healthy' | 'pending'
export type CorpusView = 'imported' | 'ignored' | 'all'
export type CollectorScope =
  | 'everything'
  | 'strategies'
  | 'indicators'
  | 'libraries'
  | 'all-results'
export type CollectorSortMode = 'both' | 'recent' | 'default'
export type CollectorRunMode = 'continuous' | 'single'
export type CollectorServiceStatus = 'unknown' | 'connected' | 'disconnected'
export type VisibleCorpusRow =
  | { kind: 'imported'; key: string; sortTime: number; item: TradingViewImportedStrategy }
  | { kind: 'ignored'; key: string; sortTime: number; item: TradingViewIgnoredAttempt }

export const IMPORT_ROW_HEIGHT = 104
export const VIRTUAL_OVERSCAN = 8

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

export const deriveCollectorServiceStatus = (
  snapshot: TradingViewCollectorServiceSnapshot,
): CollectorServiceStatus => {
  if (snapshot.reachable) return 'connected'
  if (snapshot.state === 'starting') return 'unknown'
  return 'disconnected'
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

export const isHealthy = (item: TradingViewImportedStrategy) =>
  item.engine_last_status === 'completed' && !item.engine_debug_required

export const isPending = (item: TradingViewImportedStrategy) =>
  !item.engine_last_status || (!item.engine_debug_required && item.engine_last_status !== 'completed')

export const isActiveCompileStatus = (value?: string | null) => value === 'queued' || value === 'running'

export const isCollectorActive = (snapshot: TradingViewCollectorSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

export const isTradingViewRunActive = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

export const getHealthFilterMatch = (item: TradingViewImportedStrategy, filter: HealthFilter) => {
  if (filter === 'all') return true
  if (filter === 'needs-debug') return item.engine_debug_required
  if (filter === 'healthy') return isHealthy(item)
  return isPending(item)
}

export const statusBadge = (item: TradingViewImportedStrategy) => {
  if (item.engine_debug_required) {
    return {
      label: 'Incorrect',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      icon: Wrench,
    }
  }
  if (isHealthy(item)) {
    return {
      label: 'Correct',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      icon: CheckCircle2,
    }
  }
  return {
    label: 'Pending',
    className:
      'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
    icon: AlertTriangle,
  }
}

export const collectorBadge = (snapshot: TradingViewCollectorSnapshot | null) => {
  switch (snapshot?.status) {
    case 'running':
      return {
        label: 'Running',
        className:
          'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
      }
    case 'stopping':
      return {
        label: 'Stopping',
        className:
          'border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className:
          'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      }
    case 'completed':
      return {
        label: 'Completed',
        className:
          'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      }
    case 'stopped':
      return {
        label: 'Paused',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
    default:
      return {
        label: 'Idle',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
  }
}

export const collectorServiceBadge = (status: CollectorServiceStatus, pinging: boolean) => {
  if (pinging) {
    return {
      label: 'Checking daemon',
      className:
        'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
    }
  }
  if (status === 'connected') {
    return {
      label: 'Daemon online',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    }
  }
  if (status === 'disconnected') {
    return {
      label: 'Daemon offline',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
    }
  }
  return {
    label: 'Daemon unknown',
    className: 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
  }
}

export const tradingViewRunBadge = (snapshot: TradingViewRunSnapshot | null) => {
  switch (snapshot?.status) {
    case 'running':
      return {
        label: 'Running',
        className:
          'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
      }
    case 'stopping':
      return {
        label: 'Stopping',
        className:
          'border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className:
          'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      }
    case 'completed':
      return {
        label: 'Completed',
        className:
          'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      }
    case 'stopped':
      return {
        label: 'Stopped',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
    default:
      return {
        label: 'Idle',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
  }
}

const itemSortRank = (item: TradingViewImportedStrategy) => {
  if (item.engine_debug_required) return 0
  if (isPending(item)) return 1
  return 2
}

export const compareImports = (left: TradingViewImportedStrategy, right: TradingViewImportedStrategy) => {
  const rankDelta = itemSortRank(left) - itemSortRank(right)
  if (rankDelta !== 0) return rankDelta

  const leftTime =
    left.engine_last_failure_at ??
    left.metadata_updated_at ??
    left.source_updated_at ??
    left.source_created_at ??
    0
  const rightTime =
    right.engine_last_failure_at ??
    right.metadata_updated_at ??
    right.source_updated_at ??
    right.source_created_at ??
    0

  return rightTime - leftTime
}

export const mergeCompileStatusIntoImport = (
  item: TradingViewImportedStrategy,
  status: StrategyCompileStatus,
): TradingViewImportedStrategy => {
  if (item.strategy_id !== status.strategy_id) return item
  const failed = status.status === 'failed'
  return {
    ...item,
    engine_last_status: status.status,
    engine_last_stage: status.stage,
    engine_last_message: status.message ?? item.engine_last_message,
    engine_last_error: failed ? status.error ?? status.message ?? null : null,
    engine_last_failure_at: failed ? status.updated_at : null,
    engine_debug_required: failed,
  }
}

export const upsertImportedStrategy = (
  current: TradingViewImportedStrategy[],
  incoming: TradingViewImportedStrategy,
) => {
  const index = current.findIndex((item) => item.strategy_id === incoming.strategy_id)
  if (index === -1) {
    return [incoming, ...current]
  }
  const next = [...current]
  next[index] = incoming
  return next
}

export const upsertIgnoredAttempt = (
  current: TradingViewIgnoredAttempt[],
  incoming: TradingViewIgnoredAttempt,
) => {
  const index = current.findIndex((item) => item.external_id === incoming.external_id)
  if (index === -1) {
    return [incoming, ...current]
  }
  const next = [...current]
  next[index] = incoming
  return next
}

export const compareIgnoredAttempts = (
  left: TradingViewIgnoredAttempt,
  right: TradingViewIgnoredAttempt,
) => right.last_seen_at - left.last_seen_at
