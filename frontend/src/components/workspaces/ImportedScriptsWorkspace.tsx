import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderDown,
  Play,
  RefreshCw,
  Square,
  Wrench,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import {
  API_BASE_URL,
  TV_COLLECTOR_API_BASE_URL,
  api,
  type StrategyCompileStatus,
  type StrategyResponse,
  type TradingViewCollectorServiceSnapshot,
  type TradingViewCollectorSnapshot,
  type TradingViewIgnoredAttempt,
  type TradingViewImportedStrategy,
  type TradingViewRunSnapshot,
} from '../../lib/api'
import { toStrategyListItems, upsertCachedStrategy } from '../../lib/strategyCatalog'
import { useAppStore } from '../../store/appStore'
import { useAppEventsStore } from '../../store/appEventsStore'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'

type ImportedScriptsWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenLibrary?: () => void
}

type HealthFilter = 'all' | 'needs-debug' | 'healthy' | 'pending'
type CorpusView = 'imported' | 'ignored' | 'all'
type CollectorScope = 'everything' | 'strategies' | 'indicators' | 'libraries' | 'all-results'
type CollectorSortMode = 'both' | 'recent' | 'default'
type CollectorRunMode = 'continuous' | 'single'
type CollectorServiceStatus = 'unknown' | 'connected' | 'disconnected'
type VisibleCorpusRow =
  | { kind: 'imported'; key: string; sortTime: number; item: TradingViewImportedStrategy }
  | { kind: 'ignored'; key: string; sortTime: number; item: TradingViewIgnoredAttempt }

const IMPORT_ROW_HEIGHT = 92
const VIRTUAL_OVERSCAN = 8

const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

const formatDateTime = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatStageLabel = (value?: string | null) => {
  if (!value) return 'No stage'
  return value.replace(/_/g, ' ')
}

const normalizeProviderMessage = (value?: string | null) => {
  if (!value) return 'n/a'

  const htmlIndex = value.search(/<!doctype|<html/i)
  const trimmed = htmlIndex >= 0 ? value.slice(0, htmlIndex) : value
  return trimmed.replace(/\s+$/g, '')
}

const buildCollectorServiceMessage = (error?: unknown) =>
  error instanceof Error
    ? error.message
    : `Collector API unreachable at ${TV_COLLECTOR_API_BASE_URL}. Check that the service is running.`

const isCollectorConnectivityError = (error: unknown) => {
  if (!(error instanceof Error)) return false
  const errorWithCode = error as Error & { code?: string }
  return (
    errorWithCode.code === 'COLLECTOR_API_UNREACHABLE' ||
    error.message.includes('Collector API') ||
    error.message.includes(TV_COLLECTOR_API_BASE_URL)
  )
}

const deriveCollectorServiceStatus = (
  snapshot: TradingViewCollectorServiceSnapshot,
): CollectorServiceStatus => {
  if (snapshot.reachable) return 'connected'
  if (snapshot.state === 'starting') return 'unknown'
  return 'disconnected'
}

const formatCollectorMode = (value: boolean) => (value ? 'continuous' : 'single sweep')
const formatCollectorVerificationMode = (value?: boolean) =>
  value ? 'collect + verify' : 'collect only'

const formatCollectorScope = (snapshot: TradingViewCollectorSnapshot) => {
  const enabled: string[] = []
  if (snapshot.config.include_all_results) enabled.push('all')
  if (snapshot.config.include_strategies) enabled.push('strategies')
  if (snapshot.config.include_indicators) enabled.push('indicators')
  if (snapshot.config.include_libraries) enabled.push('libraries')
  return enabled.length > 0 ? enabled.join(' + ') : 'none'
}

const formatCollectorSort = (snapshot: TradingViewCollectorSnapshot) => {
  if (snapshot.config.include_recent_sort && snapshot.config.include_default_sort) return 'recent + default'
  if (snapshot.config.include_recent_sort) return 'recent only'
  return 'default only'
}

const isHealthy = (item: TradingViewImportedStrategy) =>
  item.engine_last_status === 'completed' && !item.engine_debug_required

const isPending = (item: TradingViewImportedStrategy) =>
  !item.engine_last_status || (!item.engine_debug_required && item.engine_last_status !== 'completed')

const isActiveCompileStatus = (value?: string | null) => value === 'queued' || value === 'running'

const isCollectorActive = (snapshot: TradingViewCollectorSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

const isTradingViewRunActive = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

const getHealthFilterMatch = (item: TradingViewImportedStrategy, filter: HealthFilter) => {
  if (filter === 'all') return true
  if (filter === 'needs-debug') return item.engine_debug_required
  if (filter === 'healthy') return isHealthy(item)
  return isPending(item)
}

const statusBadge = (item: TradingViewImportedStrategy) => {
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

const collectorBadge = (snapshot: TradingViewCollectorSnapshot | null) => {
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

const collectorServiceBadge = (status: CollectorServiceStatus, pinging: boolean) => {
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

const tradingViewRunBadge = (snapshot: TradingViewRunSnapshot | null) => {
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

const compareImports = (left: TradingViewImportedStrategy, right: TradingViewImportedStrategy) => {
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

const toSavedStrategy = (strategy: StrategyResponse) => ({
  id: strategy.id,
  name: strategy.name,
  code: strategy.code,
  createdAt: strategy.created_at,
  updatedAt: strategy.updated_at,
})

const mergeCompileStatusIntoImport = (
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

const upsertImportedStrategy = (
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

const upsertIgnoredAttempt = (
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

const compareIgnoredAttempts = (
  left: TradingViewIgnoredAttempt,
  right: TradingViewIgnoredAttempt,
) => right.last_seen_at - left.last_seen_at

function CompactStat({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: string
  tone?: 'default' | 'success' | 'danger' | 'warning'
}) {
  const toneClassName =
    tone === 'success'
      ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]'
      : tone === 'danger'
        ? 'border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.1)] text-destructive'
        : tone === 'warning'
          ? 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]'
          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-foreground'

  return (
    <div className={`rounded-full border px-3 py-1.5 text-xs ${toneClassName}`}>
      <span className="font-semibold">{label}</span>
      <span className="ml-2">{value}</span>
    </div>
  )
}

function DetailCard({
  label,
  value,
  subtle,
}: {
  label: string
  value: string
  subtle?: boolean
}) {
  return (
    <div className="rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.38)] px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </div>
      <div
        className={`mt-1 text-sm ${subtle ? 'text-muted-foreground' : 'text-foreground'}`}
        title={value}
      >
        {value}
      </div>
    </div>
  )
}

export default function ImportedScriptsWorkspace({
  onOpenStudio,
  onOpenLibrary,
}: ImportedScriptsWorkspaceProps) {
  const { strategies, setStrategies, setCurrentStrategy, setCode } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
    }),
    shallow,
  )
  const {
    lastStrategyCompileUpdate,
    tradingviewCollectorUpdate,
    tradingviewRunUpdate,
    lastTradingViewImportUpsert,
    lastTradingViewIgnoredAttemptUpsert,
  } =
    useAppEventsStore(
    (state) => ({
      lastStrategyCompileUpdate: state.lastStrategyCompileUpdate,
      tradingviewCollectorUpdate: state.lastTradingViewCollectorUpdate,
      tradingviewRunUpdate: state.lastTradingViewRunUpdate,
      lastTradingViewImportUpsert: state.lastTradingViewImportUpsert,
      lastTradingViewIgnoredAttemptUpsert: state.lastTradingViewIgnoredAttemptUpsert,
    }),
    shallow,
  )

  const [imports, setImports] = useState<TradingViewImportedStrategy[]>([])
  const [ignoredAttempts, setIgnoredAttempts] = useState<TradingViewIgnoredAttempt[]>([])
  const [collectorSnapshot, setCollectorSnapshot] = useState<TradingViewCollectorSnapshot | null>(
    null,
  )
  const [runSnapshot, setRunSnapshot] = useState<TradingViewRunSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [collectorLoading, setCollectorLoading] = useState(false)
  const [collectorServiceSnapshot, setCollectorServiceSnapshot] =
    useState<TradingViewCollectorServiceSnapshot | null>(null)
  const [collectorServiceStatus, setCollectorServiceStatus] =
    useState<CollectorServiceStatus>('unknown')
  const [collectorServiceCheckedAt, setCollectorServiceCheckedAt] = useState<number | null>(null)
  const [collectorServiceMessage, setCollectorServiceMessage] = useState<string | null>(null)
  const [collectorServicePinging, setCollectorServicePinging] = useState(false)
  const [collectorServiceCommand, setCollectorServiceCommand] = useState<'start' | 'stop' | null>(
    null,
  )
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [queueingIds, setQueueingIds] = useState<Record<string, boolean>>({})
  const [batchQueueingScope, setBatchQueueingScope] = useState<
    'incorrect' | 'pending' | 'all' | null
  >(null)
  const [collectorSubmitting, setCollectorSubmitting] = useState<'start' | 'stop' | null>(null)
  const [runSubmittingId, setRunSubmittingId] = useState<string | null>(null)
  const [runStopping, setRunStopping] = useState(false)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [corpusView, setCorpusView] = useState<CorpusView>('imported')
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('all')
  const [collectorScope, setCollectorScope] = useState<CollectorScope>('everything')
  const [collectorSortMode, setCollectorSortMode] = useState<CollectorSortMode>('both')
  const [collectorRunMode, setCollectorRunMode] = useState<CollectorRunMode>('continuous')
  const [pagesPerFeed, setPagesPerFeed] = useState('10')
  const [runSymbol, setRunSymbol] = useState('BINANCE:SOLUSDT')
  const [runTimeframe, setRunTimeframe] = useState('1m')
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(600)
  const listViewportRef = useRef<HTMLDivElement | null>(null)
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())

  const applyCollectorServiceSnapshot = useCallback(
    (snapshot: TradingViewCollectorServiceSnapshot) => {
      setCollectorServiceSnapshot(snapshot)
      setCollectorServiceStatus(deriveCollectorServiceStatus(snapshot))
      setCollectorServiceCheckedAt(Date.now())
      setCollectorServiceMessage(snapshot.last_error ?? null)
    },
    [],
  )

  const markCollectorServiceConnected = useCallback(() => {
    setCollectorServiceStatus('connected')
    setCollectorServiceCheckedAt(Date.now())
    setCollectorServiceMessage(null)
  }, [])

  const markCollectorServiceDisconnected = useCallback((error?: unknown) => {
    setCollectorServiceStatus('disconnected')
    setCollectorServiceCheckedAt(Date.now())
    setCollectorServiceMessage(buildCollectorServiceMessage(error))
  }, [])

  const reportCollectorServiceError = useCallback(
    (error: unknown) => {
      if (isCollectorConnectivityError(error)) {
        markCollectorServiceDisconnected(error)
        return
      }
      setCollectorServiceStatus('connected')
      setCollectorServiceCheckedAt(Date.now())
      setCollectorServiceMessage(buildCollectorServiceMessage(error))
    },
    [markCollectorServiceDisconnected],
  )

  const pingCollectorService = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setCollectorServicePinging(true)
      }
      try {
        await api.tradingviewCollectorHealth()
        markCollectorServiceConnected()
        return true
      } catch (error) {
        markCollectorServiceDisconnected(error)
        return false
      } finally {
        if (!options?.silent) {
          setCollectorServicePinging(false)
        }
      }
    },
    [markCollectorServiceConnected, markCollectorServiceDisconnected],
  )

  const refreshCollectorServiceControl = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setCollectorServicePinging(true)
      }
      try {
        const response = await api.tradingviewCollectorServiceStatus()
        applyCollectorServiceSnapshot(response.snapshot)
        return response.snapshot
      } catch (error) {
        markCollectorServiceDisconnected(error)
        return null
      } finally {
        if (!options?.silent) {
          setCollectorServicePinging(false)
        }
      }
    },
    [applyCollectorServiceSnapshot, markCollectorServiceDisconnected],
  )

  const ensureCollectorServiceOnline = useCallback(
    async (options?: { silent?: boolean }) => {
      if (collectorServiceStatus === 'connected') return true
      if (options?.silent && collectorServiceStatus === 'disconnected') return false
      const snapshot = await refreshCollectorServiceControl(options)
      if (snapshot?.reachable) return true
      return pingCollectorService(options)
    },
    [collectorServiceStatus, pingCollectorService, refreshCollectorServiceControl],
  )

  const refreshCorpus = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true)
      setWorkspaceError(null)
    }
    try {
      const collectorOnline = await ensureCollectorServiceOnline(options)
      if (!collectorOnline) return
      const [importsResponse, ignoredResponse] = await Promise.all([
        api.tradingviewListImports(),
        api.tradingviewListIgnoredAttempts(),
      ])
      setImports(importsResponse.items)
      setIgnoredAttempts(ignoredResponse.items)
      markCollectorServiceConnected()
    } catch (error) {
      reportCollectorServiceError(error)
    } finally {
      if (!options?.silent) {
        setLoading(false)
      }
    }
  }, [ensureCollectorServiceOnline, markCollectorServiceConnected, reportCollectorServiceError])

  const refreshCollectorStatus = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setCollectorLoading(true)
    }
    try {
      const collectorOnline = await ensureCollectorServiceOnline(options)
      if (!collectorOnline) return
      const response = await api.tradingviewCollectorStatus()
      setCollectorSnapshot(response.snapshot)
      markCollectorServiceConnected()
    } catch (error) {
      reportCollectorServiceError(error)
    } finally {
      if (!options?.silent) {
        setCollectorLoading(false)
      }
    }
  }, [ensureCollectorServiceOnline, markCollectorServiceConnected, reportCollectorServiceError])

  const refreshRunStatus = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setCollectorLoading(true)
    }
    try {
      const response = await api.tradingviewRunStatus()
      setRunSnapshot(response.snapshot)
    } catch {
      setRunSnapshot(null)
    } finally {
      if (!options?.silent) {
        setCollectorLoading(false)
      }
    }
  }, [])

  const refreshWorkspace = useCallback(async () => {
    setLoading(true)
    setCollectorLoading(true)
    setWorkspaceError(null)
    try {
      const serviceSnapshot = await refreshCollectorServiceControl({ silent: true })
      const collectorOnline = serviceSnapshot?.reachable ?? false
      const runResult = await Promise.allSettled([api.tradingviewRunStatus()])

      if (collectorOnline) {
        const [importsResult, ignoredResult, collectorResult] = await Promise.allSettled([
          api.tradingviewListImports(),
          api.tradingviewListIgnoredAttempts(),
          api.tradingviewCollectorStatus(),
        ])

        if (importsResult.status === 'fulfilled') {
          setImports(importsResult.value.items)
        }
        if (ignoredResult.status === 'fulfilled') {
          setIgnoredAttempts(ignoredResult.value.items)
        }
        if (collectorResult.status === 'fulfilled') {
          setCollectorSnapshot(collectorResult.value.snapshot)
        }

        const collectorFailure = [importsResult, ignoredResult, collectorResult].find(
          (result): result is PromiseRejectedResult => result.status === 'rejected',
        )?.reason

        if (collectorFailure) {
          reportCollectorServiceError(collectorFailure)
        } else {
          markCollectorServiceConnected()
        }
      }

      if (runResult[0].status === 'fulfilled') {
        setRunSnapshot(runResult[0].value.snapshot)
      } else {
        setRunSnapshot(null)
      }
    } finally {
      setLoading(false)
      setCollectorLoading(false)
    }
  }, [markCollectorServiceConnected, refreshCollectorServiceControl, reportCollectorServiceError])

  useEffect(() => {
    void refreshWorkspace()
  }, [refreshWorkspace])

  useEffect(() => {
    void refreshCollectorServiceControl({ silent: true })
  }, [refreshCollectorServiceControl])

  useEffect(() => {
    if (!tradingviewCollectorUpdate) return
    setCollectorSnapshot(tradingviewCollectorUpdate)
    markCollectorServiceConnected()
  }, [markCollectorServiceConnected, tradingviewCollectorUpdate])

  useEffect(() => {
    if (!tradingviewRunUpdate) return
    setRunSnapshot(tradingviewRunUpdate)
  }, [tradingviewRunUpdate])

  useEffect(() => {
    if (!lastStrategyCompileUpdate) return
    setImports((current) =>
      current.map((item) => mergeCompileStatusIntoImport(item, lastStrategyCompileUpdate)),
    )
  }, [lastStrategyCompileUpdate])

  useEffect(() => {
    if (!lastTradingViewImportUpsert) return
    setImports((current) => upsertImportedStrategy(current, lastTradingViewImportUpsert.item))
  }, [lastTradingViewImportUpsert])

  useEffect(() => {
    if (!lastTradingViewIgnoredAttemptUpsert) return
    setIgnoredAttempts((current) => upsertIgnoredAttempt(current, lastTradingViewIgnoredAttemptUpsert.item))
  }, [lastTradingViewIgnoredAttemptUpsert])

  const hasActiveCompiles = useMemo(
    () => imports.some((item) => isActiveCompileStatus(item.engine_last_status)),
    [imports],
  )
  const collectorServiceConnected = collectorServiceStatus === 'connected'
  const collectorActive = collectorServiceConnected && isCollectorActive(collectorSnapshot)
  const tradingViewRunActive = isTradingViewRunActive(runSnapshot)
  const collectorCanResume = collectorServiceConnected && collectorSnapshot?.status === 'stopped'

  useEffect(() => {
    if (!hasActiveCompiles && !collectorActive) return
    const timer = window.setInterval(() => {
      void refreshCorpus({ silent: true })
    }, 15000)
    return () => window.clearInterval(timer)
  }, [collectorActive, hasActiveCompiles, refreshCorpus])

  useEffect(() => {
    if (!collectorActive) return
    const timer = window.setInterval(() => {
      void refreshCollectorStatus({ silent: true })
    }, 2000)
    return () => window.clearInterval(timer)
  }, [collectorActive, refreshCollectorStatus])

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshCollectorServiceControl({ silent: true })
    }, collectorServiceStatus === 'disconnected' ? 5000 : 15000)
    return () => window.clearInterval(timer)
  }, [collectorServiceStatus, refreshCollectorServiceControl])

  useEffect(() => {
    if (!tradingViewRunActive) return
    const timer = window.setInterval(() => {
      void refreshRunStatus({ silent: true })
    }, 1500)
    return () => window.clearInterval(timer)
  }, [refreshRunStatus, tradingViewRunActive])

  useEffect(() => {
    const viewport = listViewportRef.current
    if (!viewport) return

    const updateMetrics = () => {
      setScrollTop(viewport.scrollTop)
      setViewportHeight(viewport.clientHeight)
    }

    updateMetrics()
    const handleScroll = () => setScrollTop(viewport.scrollTop)
    viewport.addEventListener('scroll', handleScroll, { passive: true })
    const observer = new ResizeObserver(updateMetrics)
    observer.observe(viewport)

    return () => {
      viewport.removeEventListener('scroll', handleScroll)
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    const viewport = listViewportRef.current
    if (!viewport) return
    viewport.scrollTop = 0
    setScrollTop(0)
  }, [corpusView, deferredQuery, healthFilter])

  const sortedImports = useMemo(() => [...imports].sort(compareImports), [imports])
  const sortedIgnoredAttempts = useMemo(
    () => [...ignoredAttempts].sort(compareIgnoredAttempts),
    [ignoredAttempts],
  )

  const visibleRows = useMemo<VisibleCorpusRow[]>(() => {
    const importMatchesQuery = (item: TradingViewImportedStrategy) => {
      if (!getHealthFilterMatch(item, healthFilter)) return false
      if (!deferredQuery) return true
      const haystack = [
        item.remote_name,
        item.strategy_name,
        item.author_username ?? '',
        item.description ?? '',
        item.engine_last_message ?? '',
        item.engine_last_error ?? '',
        item.engine_last_stage ?? '',
        item.strategy_kind,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    }

    const ignoredMatchesQuery = (item: TradingViewIgnoredAttempt) => {
      if (!deferredQuery) return true
      const haystack = [
        item.remote_name,
        item.author_username ?? '',
        item.reason,
        item.script_type ?? '',
        item.last_feed_script_type ?? '',
        item.last_sort ?? '',
        item.detail_url,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    }

    if (corpusView === 'imported') {
      return sortedImports
        .filter(importMatchesQuery)
        .map((item) => ({
          kind: 'imported' as const,
          key: `import:${item.strategy_id}`,
          sortTime:
            item.engine_last_failure_at ??
            item.metadata_updated_at ??
            item.source_updated_at ??
            item.source_created_at ??
            0,
          item,
        }))
    }

    if (corpusView === 'ignored') {
      return sortedIgnoredAttempts
        .filter(ignoredMatchesQuery)
        .map((item) => ({
          kind: 'ignored' as const,
          key: `ignored:${item.external_id}`,
          sortTime: item.last_seen_at,
          item,
        }))
    }

    const importRows = sortedImports
      .filter((item) => {
        if (!deferredQuery) return true
        const haystack = [
          item.remote_name,
          item.strategy_name,
          item.author_username ?? '',
          item.description ?? '',
          item.engine_last_message ?? '',
          item.engine_last_error ?? '',
          item.engine_last_stage ?? '',
          item.strategy_kind,
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(deferredQuery)
      })
      .map((item) => ({
        kind: 'imported' as const,
        key: `import:${item.strategy_id}`,
        sortTime:
          item.engine_last_failure_at ??
          item.metadata_updated_at ??
          item.source_updated_at ??
          item.source_created_at ??
          0,
        item,
      }))
    const ignoredRows = sortedIgnoredAttempts
      .filter(ignoredMatchesQuery)
      .map((item) => ({
        kind: 'ignored' as const,
        key: `ignored:${item.external_id}`,
        sortTime: item.last_seen_at,
        item,
      }))

    return [...importRows, ...ignoredRows].sort((left, right) => right.sortTime - left.sortTime)
  }, [corpusView, deferredQuery, healthFilter, sortedIgnoredAttempts, sortedImports])

  const importsStats = useMemo(() => {
    const total = imports.length
    const incorrect = imports.filter((item) => item.engine_debug_required).length
    const correct = imports.filter((item) => isHealthy(item)).length
    const pending = imports.filter((item) => isPending(item)).length
    const progress = total > 0 ? Math.round((correct / total) * 100) : 0
    return { total, incorrect, correct, pending, progress, ignored: ignoredAttempts.length }
  }, [ignoredAttempts.length, imports])

  const nextIssue = useMemo(
    () => sortedImports.find((item) => item.engine_debug_required || isPending(item)) ?? null,
    [sortedImports],
  )

  const startIndex = useMemo(
    () => Math.max(0, Math.floor(scrollTop / IMPORT_ROW_HEIGHT) - VIRTUAL_OVERSCAN),
    [scrollTop],
  )
  const endIndex = useMemo(() => {
    const visibleCount = Math.ceil(viewportHeight / IMPORT_ROW_HEIGHT) + VIRTUAL_OVERSCAN * 2
    return Math.min(visibleRows.length, startIndex + visibleCount)
  }, [startIndex, viewportHeight, visibleRows.length])
  const virtualItems = useMemo(
    () =>
      visibleRows.slice(startIndex, endIndex).map((row, offset) => ({
        row,
        top: (startIndex + offset) * IMPORT_ROW_HEIGHT,
      })),
    [endIndex, startIndex, visibleRows],
  )

  const openStrategyInStudio = useCallback(
    async (strategyId: string) => {
      setOpeningId(strategyId)
      setWorkspaceError(null)
      try {
        const cached = strategies.find((strategy) => strategy.id === strategyId)
        if (cached) {
          setCurrentStrategy(cached)
          setCode(cached.code)
          onOpenStudio?.()
          return
        }

        const strategy = await api.getStrategy(strategyId)
        setStrategies(toStrategyListItems(upsertCachedStrategy(strategy)))
        setCurrentStrategy(toSavedStrategy(strategy))
        setCode(strategy.code)
        onOpenStudio?.()
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to open imported script.',
        )
      } finally {
        setOpeningId((current) => (current === strategyId ? null : current))
      }
    },
    [onOpenStudio, setCode, setCurrentStrategy, setStrategies, strategies],
  )

  const applyQueuedStatuses = useCallback((statuses: StrategyCompileStatus[]) => {
    if (statuses.length === 0) return
    const byId = new Map(statuses.map((status) => [status.strategy_id, status]))
    setImports((current) =>
      current.map((item) => {
        const status = byId.get(item.strategy_id)
        return status ? mergeCompileStatusIntoImport(item, status) : item
      }),
    )
  }, [])

  const handleRecheck = useCallback(
    async (strategyId: string) => {
      setQueueingIds((current) => ({ ...current, [strategyId]: true }))
      setWorkspaceError(null)
      try {
        const status = await api.queueStrategyCompile(strategyId)
        applyQueuedStatuses([status])
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue script recheck.',
        )
      } finally {
        setQueueingIds((current) => {
          const next = { ...current }
          delete next[strategyId]
          return next
        })
      }
    },
    [applyQueuedStatuses],
  )

  const handleBatchRecheck = useCallback(
    async (scope: 'incorrect' | 'pending' | 'all') => {
      setBatchQueueingScope(scope)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewRecheckImports({ scope, limit: 500 })
        applyQueuedStatuses(response.items)
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue import status refresh.',
        )
      } finally {
        setBatchQueueingScope((current) => (current === scope ? null : current))
      }
    },
    [applyQueuedStatuses],
  )

  const handleStartCollectorService = useCallback(async () => {
    setCollectorServiceCommand('start')
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewStartCollectorService()
      applyCollectorServiceSnapshot(response.snapshot)
      if (response.snapshot.reachable) {
        await refreshCollectorStatus({ silent: true })
        await refreshCorpus({ silent: true })
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to start collector service.',
      )
    } finally {
      setCollectorServiceCommand((current) => (current === 'start' ? null : current))
    }
  }, [applyCollectorServiceSnapshot, refreshCollectorStatus, refreshCorpus])

  const handleStopCollectorService = useCallback(async () => {
    setCollectorServiceCommand('stop')
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewStopCollectorService()
      applyCollectorServiceSnapshot(response.snapshot)
      setCollectorSnapshot(null)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to stop collector service.',
      )
    } finally {
      setCollectorServiceCommand((current) => (current === 'stop' ? null : current))
    }
  }, [applyCollectorServiceSnapshot])

  const handleStartCollector = useCallback(async () => {
    setCollectorSubmitting('start')
    setWorkspaceError(null)
    try {
      const collectorOnline = await ensureCollectorServiceOnline()
      if (!collectorOnline) return
      const pages = Math.max(1, Math.min(50, Number.parseInt(pagesPerFeed, 10) || 10))
      const response = await api.tradingviewStartCollector({
        include_all_results:
          collectorScope === 'everything' || collectorScope === 'all-results',
        include_strategies:
          collectorScope === 'everything' || collectorScope === 'strategies',
        include_indicators:
          collectorScope === 'everything' || collectorScope === 'indicators',
        include_libraries:
          collectorScope === 'everything' || collectorScope === 'libraries',
        include_recent_sort: collectorSortMode !== 'default',
        include_default_sort: collectorSortMode !== 'recent',
        queue_compile_after_import: false,
        pages_per_feed: pages,
        continuous: collectorRunMode === 'continuous',
      })
      setCollectorSnapshot(response.snapshot)
      markCollectorServiceConnected()
      void refreshCorpus({ silent: true })
    } catch (error) {
      if (isCollectorConnectivityError(error)) {
        reportCollectorServiceError(error)
      } else {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to start TradingView collector.',
        )
      }
    } finally {
      setCollectorSubmitting((current) => (current === 'start' ? null : current))
    }
  }, [
    collectorRunMode,
    collectorScope,
    collectorSortMode,
    ensureCollectorServiceOnline,
    markCollectorServiceConnected,
    pagesPerFeed,
    refreshCorpus,
    reportCollectorServiceError,
  ])

  const handleStopCollector = useCallback(async () => {
    setCollectorSubmitting('stop')
    setWorkspaceError(null)
    try {
      const collectorOnline = await ensureCollectorServiceOnline()
      if (!collectorOnline) return
      const response = await api.tradingviewStopCollector()
      setCollectorSnapshot(response.snapshot)
      markCollectorServiceConnected()
    } catch (error) {
      if (isCollectorConnectivityError(error)) {
        reportCollectorServiceError(error)
      } else {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to stop TradingView collector.',
        )
      }
    } finally {
      setCollectorSubmitting((current) => (current === 'stop' ? null : current))
    }
  }, [ensureCollectorServiceOnline, markCollectorServiceConnected, reportCollectorServiceError])

  const handleStartTradingViewRun = useCallback(
    async (strategyId: string) => {
      setRunSubmittingId(strategyId)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewStartRun({
          strategy_id: strategyId,
          symbol: runSymbol.trim() || 'BINANCE:SOLUSDT',
          timeframe: runTimeframe.trim() || '1m',
          require_auth: true,
        })
        setRunSnapshot(response.snapshot)
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to start original TradingView run.',
        )
      } finally {
        setRunSubmittingId((current) => (current === strategyId ? null : current))
      }
    },
    [runSymbol, runTimeframe],
  )

  const handleStopTradingViewRun = useCallback(async () => {
    setRunStopping(true)
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewStopRun()
      setRunSnapshot(response.snapshot)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to stop original TradingView run.',
      )
    } finally {
      setRunStopping(false)
    }
  }, [])

  const openNextIssue = useCallback(() => {
    if (!nextIssue) return
    void openStrategyInStudio(nextIssue.strategy_id)
  }, [nextIssue, openStrategyInStudio])

  const collectorBadgeState = collectorBadge(collectorSnapshot)
  const collectorServiceBadgeState = collectorServiceBadge(
    collectorServiceStatus,
    collectorServicePinging,
  )
  const collectorLogs = collectorSnapshot?.recent_logs ?? []
  const collectorCurrentAction =
    collectorSnapshot?.current_item_name ||
    collectorSnapshot?.last_error ||
    'Collection is idle.'
  const collectorServiceSummary = collectorServicePinging
    ? 'Checking collector daemon...'
    : collectorServiceStatus === 'connected'
      ? `daemon online | last ping ${formatDateTime(collectorServiceCheckedAt)}`
      : collectorServiceStatus === 'disconnected'
        ? `daemon offline | last ping ${formatDateTime(collectorServiceCheckedAt)}`
        : 'daemon status unknown'
  const collectorServiceControlSummary = collectorServiceSnapshot
    ? collectorServiceSnapshot.launched_by_app
      ? `launched from main app | pid ${collectorServiceSnapshot.pid ?? 'n/a'}`
      : collectorServiceSnapshot.reachable
        ? 'running outside main app'
        : 'not running'
    : 'n/a'
  const tradingViewRunBadgeState = tradingViewRunBadge(runSnapshot)
  const tradingViewRunLogs = runSnapshot?.recent_logs ?? []
  const tradingViewRunCurrentAction =
    runSnapshot?.strategy_name ||
    runSnapshot?.last_error ||
    'Original TradingView run is idle.'
  const tradingViewRunScreenshotUrl = useMemo(() => {
    const artifact = runSnapshot?.artifacts.find((item) => item.kind === 'screenshot')
    if (!artifact) return null
    const url = new URL(artifact.download_url, API_BASE_URL)
    if (runSnapshot?.updated_at) {
      url.searchParams.set('t', String(runSnapshot.updated_at))
    }
    return url.toString()
  }, [runSnapshot])
  const tradingViewRunScreenshotName = useMemo(() => {
    const artifact = runSnapshot?.artifacts.find((item) => item.kind === 'screenshot')
    return artifact?.file_name ?? null
  }, [runSnapshot])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section className="shell-panel flex-shrink-0 overflow-hidden rounded-[28px]">
          <div className="flex min-w-0 flex-col gap-4 bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.14),transparent_42%),linear-gradient(180deg,hsl(var(--surface-soft)/0.48),transparent)] px-5 py-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-3xl">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.85)]">
                  Imports Debug
                </div>
                <h2 className="mt-1.5 text-xl font-semibold text-foreground">
                  Imported script corpus
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void refreshWorkspace()}
                  disabled={loading || collectorLoading}
                >
                  {loading || collectorLoading ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  Reload
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleBatchRecheck('incorrect')}
                  disabled={batchQueueingScope !== null}
                >
                  {batchQueueingScope === 'incorrect' ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Wrench size={14} />
                  )}
                  Recheck incorrect
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleBatchRecheck('pending')}
                  disabled={batchQueueingScope !== null}
                >
                  {batchQueueingScope === 'pending' ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Activity size={14} />
                  )}
                  Verify pending
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleBatchRecheck('all')}
                  disabled={batchQueueingScope !== null}
                >
                  {batchQueueingScope === 'all' ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  Recheck all
                </Button>
                {nextIssue ? (
                  <Button variant="secondary" size="sm" onClick={openNextIssue}>
                    <Wrench size={14} />
                    Open next issue
                  </Button>
                ) : null}
                {onOpenLibrary ? (
                  <Button variant="primary" size="sm" onClick={onOpenLibrary}>
                    <FolderDown size={14} />
                    Open TV Library
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <CompactStat label="Imported" value={String(importsStats.total)} />
              <CompactStat label="Ignored" value={String(importsStats.ignored)} />
              <CompactStat label="Correct" value={String(importsStats.correct)} tone="success" />
              <CompactStat label="Incorrect" value={String(importsStats.incorrect)} tone="danger" />
              <CompactStat label="Pending" value={String(importsStats.pending)} tone="warning" />
              <CompactStat label="Progress" value={`${importsStats.progress}%`} />
            </div>

            <div className="grid gap-4 xl:grid-cols-[1.25fr_0.95fr]">
              <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${collectorBadgeState.className}`}
                    >
                      <Activity size={12} />
                      {collectorBadgeState.label}
                    </div>
                    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
                      Phase {formatStageLabel(collectorSnapshot?.current_phase ?? 'idle')}
                    </div>
                    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
                      {collectorSnapshot
                        ? formatCollectorScope(collectorSnapshot)
                        : 'strategies + indicators'}
                    </div>
                    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
                      {collectorSnapshot
                        ? formatCollectorSort(collectorSnapshot)
                        : 'recent + default'}
                    </div>
                    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
                      {formatCollectorVerificationMode(
                        collectorSnapshot?.config.queue_compile_after_import,
                      )}
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${collectorServiceBadgeState.className}`}
                    >
                      {collectorServicePinging ? (
                        <RefreshCw size={12} className="animate-spin" />
                      ) : (
                        <Activity size={12} />
                      )}
                      {collectorServiceBadgeState.label}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={collectorScope}
                      onChange={(event) => setCollectorScope(event.target.value as CollectorScope)}
                      className="min-w-[190px]"
                    >
                      <option value="everything">All filters</option>
                      <option value="all-results">All only</option>
                      <option value="strategies">Strategies only</option>
                      <option value="indicators">Indicators only</option>
                      <option value="libraries">Libraries only</option>
                    </Select>
                    <Select
                      value={collectorSortMode}
                      onChange={(event) =>
                        setCollectorSortMode(event.target.value as CollectorSortMode)
                      }
                      className="min-w-[170px]"
                    >
                      <option value="both">Recent + Default</option>
                      <option value="recent">Recent only</option>
                      <option value="default">Default only</option>
                    </Select>
                    <Input
                      value={pagesPerFeed}
                      onChange={(event) => setPagesPerFeed(event.target.value)}
                      type="number"
                      min={1}
                      max={50}
                      size="sm"
                      className="w-[120px]"
                      placeholder="Pages/feed"
                    />
                    <Select
                      value={collectorRunMode}
                      onChange={(event) =>
                        setCollectorRunMode(event.target.value as CollectorRunMode)
                      }
                      className="min-w-[150px]"
                    >
                      <option value="continuous">Continuous</option>
                      <option value="single">Single sweep</option>
                    </Select>
                    <div className="flex flex-wrap items-center gap-2 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.42)] px-2 py-1">
                      <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        Daemon
                      </span>
                      <Button
                        variant={collectorServiceStatus === 'disconnected' ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() =>
                          void (collectorServiceStatus === 'disconnected'
                            ? handleStartCollectorService()
                            : pingCollectorService())
                        }
                        disabled={
                          collectorServicePinging ||
                          collectorServiceCommand !== null ||
                          collectorSubmitting !== null
                        }
                      >
                        <RefreshCw
                          size={14}
                          className={
                            collectorServicePinging || collectorServiceCommand === 'start'
                              ? 'animate-spin'
                              : ''
                          }
                        />
                        {collectorServiceStatus === 'disconnected'
                          ? 'Launch daemon'
                          : 'Check daemon'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleStopCollectorService()}
                        disabled={
                          !collectorServiceSnapshot?.launched_by_app ||
                          collectorServiceCommand !== null ||
                          collectorServiceStatus === 'disconnected'
                        }
                      >
                        {collectorServiceCommand === 'stop' ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <Square size={14} />
                        )}
                        Stop launched daemon
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.42)] px-2 py-1">
                      <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        Collection
                      </span>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void handleStartCollector()}
                        disabled={
                          collectorActive ||
                          collectorSubmitting !== null ||
                          collectorServiceStatus === 'disconnected'
                        }
                      >
                        {collectorSubmitting === 'start' ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <Play size={14} />
                        )}
                        {collectorCanResume ? 'Resume collection' : 'Start collection'}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => void handleStopCollector()}
                        disabled={
                          !collectorActive ||
                          collectorSubmitting !== null ||
                          collectorServiceStatus !== 'connected'
                        }
                      >
                        {collectorSubmitting === 'stop' ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <Square size={14} />
                        )}
                        Pause collection
                      </Button>
                    </div>
                  </div>
                </div>

                {collectorServiceStatus === 'disconnected' ? (
                  <div className="mt-4 rounded-[18px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-destructive">
                          Collector daemon is currently unreachable
                        </div>
                        <div className="mt-1 text-xs leading-5 text-muted-foreground">
                          {collectorServiceMessage ?? buildCollectorServiceMessage()}
                        </div>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void handleStartCollectorService()}
                        disabled={collectorServicePinging || collectorServiceCommand !== null}
                      >
                        <RefreshCw size={14} className={collectorServiceCommand === 'start' ? 'animate-spin' : ''} />
                        Launch collector daemon
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <DetailCard
                    label="Current activity"
                    value={collectorCurrentAction}
                    subtle={!collectorSnapshot?.current_item_name}
                  />
                  <DetailCard
                    label="Feed"
                    value={
                      collectorSnapshot
                        ? `${collectorSnapshot.current_query ?? 'n/a'} | ${collectorSnapshot.current_script_type ?? 'n/a'} | ${collectorSnapshot.current_sort ?? 'n/a'} | page ${collectorSnapshot.current_page ?? 0}`
                        : 'n/a'
                    }
                    subtle={!collectorSnapshot}
                  />
                  <DetailCard
                    label="Timing"
                    value={
                      collectorSnapshot
                        ? `${formatCollectorMode(
                            collectorSnapshot.config.continuous,
                          )} | ${formatCollectorVerificationMode(
                            collectorSnapshot.config.queue_compile_after_import,
                          )} | started ${formatDateTime(collectorSnapshot.started_at)}`
                        : 'n/a'
                    }
                    subtle={!collectorSnapshot}
                  />
                  <DetailCard
                    label="Collector daemon"
                    value={collectorServiceSummary}
                    subtle={collectorServiceStatus !== 'connected'}
                  />
                  <DetailCard
                    label="Daemon owner"
                    value={collectorServiceControlSummary}
                    subtle={!collectorServiceSnapshot?.launched_by_app}
                  />
                  <DetailCard
                    label="Endpoint"
                    value={TV_COLLECTOR_API_BASE_URL}
                    subtle={false}
                  />
                  <DetailCard
                    label="Last error"
                    value={
                      collectorSnapshot?.last_error
                        ? normalizeProviderMessage(collectorSnapshot.last_error)
                        : 'none'
                    }
                    subtle={!collectorSnapshot?.last_error}
                  />
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <CompactStat label="Cycle" value={String(collectorSnapshot?.cycle_index ?? 0)} />
                  <CompactStat label="Pages" value={String(collectorSnapshot?.pages_scanned ?? 0)} />
                  <CompactStat label="Seen" value={formatCount(collectorSnapshot?.results_seen)} />
                  <CompactStat
                    label="Imported"
                    value={String(collectorSnapshot?.imported_count ?? 0)}
                    tone="success"
                  />
                  <CompactStat
                    label="Updated"
                    value={String(collectorSnapshot?.updated_count ?? 0)}
                  />
                  <CompactStat
                    label="Verify queued"
                    value={String(collectorSnapshot?.queued_compile_count ?? 0)}
                    tone="warning"
                  />
                  <CompactStat
                    label="Skipped"
                    value={String(collectorSnapshot?.skipped_existing_count ?? 0)}
                  />
                  <CompactStat
                    label="Duplicates"
                    value={String(collectorSnapshot?.duplicate_count ?? 0)}
                  />
                  <CompactStat
                    label="Ignored"
                    value={String(collectorSnapshot?.ignored_count ?? 0)}
                  />
                  <CompactStat
                    label="Failed"
                    value={String(collectorSnapshot?.failed_import_count ?? 0)}
                    tone="danger"
                  />
                </div>
              </div>

              <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Live collector log
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {collectorSnapshot
                      ? `${collectorSnapshot.config.pages_per_feed} pages/feed | ${collectorSnapshot.config.request_delay_ms}ms delay`
                      : 'Waiting for the first run'}
                  </div>
                </div>
                <div className="mt-3 h-[210px] overflow-auto rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)] px-3 py-2">
                  {collectorLogs.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      Detailed collector progress will stream here once scanning starts.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {collectorLogs
                        .slice()
                        .reverse()
                        .map((entry, index) => (
                          <div
                            key={`${entry.timestamp}-${index}`}
                            className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-3 py-2"
                          >
                            <div className="flex items-center justify-between gap-3 text-[11px]">
                              <span
                                className={
                                  entry.level === 'error'
                                    ? 'font-semibold text-destructive'
                                    : entry.level === 'warning'
                                      ? 'font-semibold text-[hsl(var(--tv-amber))]'
                                      : 'font-semibold text-[hsl(var(--primary))]'
                                }
                              >
                                {entry.level}
                              </span>
                              <span className="text-muted-foreground">
                                {formatDateTime(entry.timestamp)}
                              </span>
                            </div>
                            <div className="mt-1 text-sm text-foreground">
                              {normalizeProviderMessage(entry.message)}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
              <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${tradingViewRunBadgeState.className}`}
                    >
                      <Activity size={12} />
                      {tradingViewRunBadgeState.label}
                    </div>
                    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
                      Stage {formatStageLabel(runSnapshot?.stage ?? 'idle')}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={runSymbol}
                      onChange={(event) => setRunSymbol(event.target.value)}
                      size="sm"
                      className="w-[180px]"
                      placeholder="BINANCE:SOLUSDT"
                    />
                    <Input
                      value={runTimeframe}
                      onChange={(event) => setRunTimeframe(event.target.value)}
                      size="sm"
                      className="w-[100px]"
                      placeholder="1m"
                    />
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => void handleStopTradingViewRun()}
                      disabled={!tradingViewRunActive || runStopping}
                    >
                      {runStopping ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : (
                        <Square size={14} />
                      )}
                      Stop TV run
                    </Button>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <DetailCard
                    label="Current strategy"
                    value={tradingViewRunCurrentAction}
                    subtle={!runSnapshot?.strategy_name}
                  />
                  <DetailCard
                    label="Target"
                    value={`${runSnapshot?.symbol ?? runSymbol} @ ${runSnapshot?.timeframe ?? runTimeframe}`}
                    subtle={!runSnapshot}
                  />
                  <DetailCard
                    label="Timing"
                    value={
                      runSnapshot
                        ? `started ${formatDateTime(runSnapshot.started_at)} | finished ${formatDateTime(runSnapshot.finished_at)}`
                        : 'n/a'
                    }
                    subtle={!runSnapshot}
                  />
                  <DetailCard
                    label="Last error"
                    value={runSnapshot?.last_error ?? 'none'}
                    subtle={!runSnapshot?.last_error}
                  />
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <CompactStat
                    label="Bars"
                    value={runSnapshot?.bars_json_path ? 'ready' : 'pending'}
                  />
                  <CompactStat label="Logs" value={runSnapshot?.logs_csv_path ? 'ready' : 'pending'} />
                  <CompactStat
                    label="Trades"
                    value={runSnapshot?.trades_xlsx_path ? 'ready' : 'pending'}
                  />
                  <CompactStat
                    label="Chart"
                    value={runSnapshot?.screenshot_path ? 'ready' : 'pending'}
                  />
                  <CompactStat
                    label="Exit"
                    value={
                      typeof runSnapshot?.exit_code === 'number'
                        ? String(runSnapshot.exit_code)
                        : 'n/a'
                    }
                    tone={runSnapshot?.status === 'failed' ? 'danger' : 'default'}
                  />
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {runSnapshot?.artifacts.map((artifact) => (
                    <a
                      key={artifact.kind}
                      href={new URL(artifact.download_url, API_BASE_URL).toString()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                    >
                      {artifact.kind}
                      <ExternalLink size={12} />
                    </a>
                  ))}
                </div>

                <div className="mt-4 rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      Chart screenshot
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {tradingViewRunScreenshotName ?? 'Will appear after original-TV capture finishes'}
                    </div>
                  </div>

                  <div className="mt-3 overflow-hidden rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)]">
                    {tradingViewRunScreenshotUrl ? (
                      <a
                        href={tradingViewRunScreenshotUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block transition hover:opacity-95"
                      >
                        <img
                          src={tradingViewRunScreenshotUrl}
                          alt="Original TradingView chart screenshot"
                          className="block h-auto max-h-[420px] w-full object-contain"
                        />
                      </a>
                    ) : (
                      <div className="flex h-[220px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
                        The chart preview will render here after the runner captures a screenshot from original TradingView.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Live TV run log
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {runSnapshot?.output_dir ?? 'Waiting for the first original-TV run'}
                  </div>
                </div>
                <div className="mt-3 h-[210px] overflow-auto rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)] px-3 py-2">
                  {tradingViewRunLogs.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      Runner stdout and stderr will stream here during original-TV capture.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {tradingViewRunLogs
                        .slice()
                        .reverse()
                        .map((entry, index) => (
                          <div
                            key={`${entry.timestamp}-${index}`}
                            className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-3 py-2"
                          >
                            <div className="flex items-center justify-between gap-3 text-[11px]">
                              <span
                                className={
                                  entry.level === 'error'
                                    ? 'font-semibold text-destructive'
                                    : entry.level === 'warning'
                                      ? 'font-semibold text-[hsl(var(--tv-amber))]'
                                      : 'font-semibold text-[hsl(var(--primary))]'
                                }
                              >
                                {entry.level}
                              </span>
                              <span className="text-muted-foreground">
                                {formatDateTime(entry.timestamp)}
                              </span>
                            </div>
                            <div className="mt-1 text-sm text-foreground">{entry.message}</div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.34),transparent)] px-4 py-3">
            <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(260px,520px)_190px_190px]">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by script, author, stage, error, engine message..."
              />
              <Select
                value={corpusView}
                onChange={(event) => setCorpusView(event.target.value as CorpusView)}
              >
                <option value="imported">Imported only</option>
                <option value="ignored">Ignored by provider</option>
                <option value="all">All corpus items</option>
              </Select>
              <Select
                value={healthFilter}
                onChange={(event) => setHealthFilter(event.target.value as HealthFilter)}
                disabled={corpusView !== 'imported'}
              >
                <option value="all">All states</option>
                <option value="needs-debug">Incorrect only</option>
                <option value="pending">Pending only</option>
                <option value="healthy">Correct only</option>
              </Select>
            </div>

            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs text-muted-foreground">
              {visibleRows.length} shown
            </div>
          </div>

          {workspaceError ? (
            <div className="mx-4 mt-3 rounded-[18px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
              {workspaceError}
            </div>
          ) : null}

          <div ref={listViewportRef} className="flex-1 overflow-auto">
            {visibleRows.length === 0 ? (
              <div className="flex min-h-[260px] items-center justify-center px-6 text-center">
                <div>
                  <div className="text-lg font-semibold text-foreground">
                    {collectorActive
                      ? 'Collector is running and the corpus is still filling up'
                      : corpusView === 'ignored'
                        ? 'No ignored provider items match this view'
                        : corpusView === 'all'
                          ? 'No corpus items match this view'
                          : 'No imported scripts match this view'}
                  </div>
                  <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                    {collectorActive
                      ? 'New strategies, indicators, and provider-side skips will appear here while the collector is running.'
                      : corpusView === 'ignored'
                        ? 'This view shows TradingView items that were skipped because the provider returned an ignorable external response such as 404 or 410.'
                        : 'Try another search or state filter, or start the TradingView collector to build a larger debug corpus.'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="min-w-[1160px]">
                <div className="sticky top-0 z-10 grid grid-cols-[132px_minmax(0,1.8fr)_minmax(0,1.4fr)_190px_232px] gap-3 border-b border-border/70 bg-[hsl(var(--surface)/0.96)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground backdrop-blur">
                  <div>Status</div>
                  <div>Script</div>
                  <div>Engine</div>
                  <div>Timeline</div>
                  <div className="text-right">Actions</div>
                </div>

                <div
                  className="relative"
                  style={{ height: `${visibleRows.length * IMPORT_ROW_HEIGHT}px` }}
                >
                  {virtualItems.map(({ row, top }) => {
                    if (row.kind === 'imported') {
                      const item = row.item
                      const badge = statusBadge(item)
                      const BadgeIcon = badge.icon
                      const isOpening = openingId === item.strategy_id
                      const isQueueing = Boolean(queueingIds[item.strategy_id])
                      const isStartingRun = runSubmittingId === item.strategy_id
                      const isCurrentRunTarget =
                        runSnapshot?.strategy_id === item.strategy_id && isTradingViewRunActive(runSnapshot)
                      const engineSummary =
                        (item.engine_debug_required ? item.engine_last_error : null) ||
                        item.engine_last_message ||
                        'No engine message recorded yet.'
                      const engineDetail =
                        item.engine_debug_required && item.engine_last_error && item.engine_last_message
                          ? item.engine_last_message
                          : `Stage ${formatStageLabel(item.engine_last_stage || item.engine_last_status)}`

                      return (
                        <article
                          key={row.key}
                          className={`absolute left-0 right-0 grid grid-cols-[132px_minmax(0,1.8fr)_minmax(0,1.4fr)_190px_232px] gap-3 border-b border-border/60 px-4 py-2 text-sm ${
                            item.engine_debug_required
                              ? 'bg-[linear-gradient(90deg,hsl(var(--tv-red)/0.05),transparent_55%)]'
                              : 'bg-transparent'
                          }`}
                          style={{ top: `${top}px`, height: `${IMPORT_ROW_HEIGHT}px` }}
                        >
                          <div className="min-w-0 overflow-hidden">
                            <div
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${badge.className}`}
                            >
                              <BadgeIcon size={12} />
                              {badge.label}
                            </div>
                            <div className="mt-1 truncate text-[11px] text-muted-foreground">
                              {formatStageLabel(item.engine_last_stage || item.engine_last_status)}
                            </div>
                          </div>

                          <div className="min-w-0 overflow-hidden">
                            <div className="truncate font-medium text-foreground">{item.remote_name}</div>
                            <div className="mt-1 truncate text-xs text-muted-foreground">
                              {(item.author_username || 'Unknown author') +
                                ' | local v' +
                                item.strategy_version +
                                ' | ' +
                                item.strategy_kind}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                              <span>{formatCount(item.likes_count)} likes</span>
                              <span>{formatCount(item.comments_count)} comments</span>
                              <span>{formatCount(item.views_count)} views</span>
                              <span>{item.stored_comments_count} cached</span>
                            </div>
                          </div>

                          <div className="min-w-0 overflow-hidden">
                            <div
                              className={`truncate text-xs font-medium ${
                                item.engine_debug_required && item.engine_last_error
                                  ? 'text-destructive'
                                  : 'text-foreground'
                              }`}
                              title={engineSummary}
                            >
                              {engineSummary}
                            </div>
                            <div
                              className="mt-1 truncate text-[11px] text-muted-foreground"
                              title={engineDetail}
                            >
                              {engineDetail}
                            </div>
                          </div>

                          <div className="text-[11px] leading-5 text-muted-foreground">
                            <div>Import: {formatDateTime(item.metadata_updated_at)}</div>
                            <div>Source: {formatDateTime(item.source_updated_at || item.source_created_at)}</div>
                            <div>Failure: {formatDateTime(item.engine_last_failure_at)}</div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => void handleRecheck(item.strategy_id)}
                              disabled={isQueueing}
                            >
                              {isQueueing ? (
                                <RefreshCw size={12} className="animate-spin" />
                              ) : (
                                <RefreshCw size={12} />
                              )}
                              Recheck
                            </Button>
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => void openStrategyInStudio(item.strategy_id)}
                              disabled={isOpening}
                            >
                              {isOpening ? <RefreshCw size={12} className="animate-spin" /> : null}
                              Open
                            </Button>
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => void handleStartTradingViewRun(item.strategy_id)}
                              disabled={isStartingRun || (tradingViewRunActive && !isCurrentRunTarget)}
                            >
                              {isStartingRun || isCurrentRunTarget ? (
                                <RefreshCw size={12} className="animate-spin" />
                              ) : (
                                <Play size={12} />
                              )}
                              TV run
                            </Button>
                            <a
                              href={item.detail_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                            >
                              Original
                              <ExternalLink size={12} />
                            </a>
                          </div>
                        </article>
                      )
                    }

                    const item = row.item
                    return (
                      <article
                        key={row.key}
                        className="absolute left-0 right-0 grid grid-cols-[132px_minmax(0,1.8fr)_minmax(0,1.4fr)_190px_232px] gap-3 border-b border-border/60 bg-[linear-gradient(90deg,hsl(var(--tv-amber)/0.06),transparent_55%)] px-4 py-2 text-sm"
                        style={{ top: `${top}px`, height: `${IMPORT_ROW_HEIGHT}px` }}
                      >
                        <div className="min-w-0 overflow-hidden">
                          <div className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] px-2.5 py-1 text-[11px] font-medium text-[hsl(var(--tv-amber))]">
                            <AlertTriangle size={12} />
                            Ignored
                          </div>
                          <div className="mt-1 truncate text-[11px] text-muted-foreground">
                            {item.status_code ? `HTTP ${item.status_code}` : 'Provider skip'}
                          </div>
                        </div>

                        <div className="min-w-0 overflow-hidden">
                          <div className="truncate font-medium text-foreground">{item.remote_name}</div>
                          <div className="mt-1 truncate text-xs text-muted-foreground">
                            {(item.author_username || 'Unknown author') +
                              ' | ' +
                              (item.script_type || 'unknown') +
                              ' | ignored x' +
                              item.occurrence_count}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                            <span>{item.last_feed_script_type || 'n/a'} feed</span>
                            <span>{item.last_sort || 'n/a'} sort</span>
                            <span>page {item.last_page ?? 0}</span>
                          </div>
                        </div>

                        <div className="min-w-0 overflow-hidden">
                          <div
                            className="truncate text-xs font-medium text-[hsl(var(--tv-amber))]"
                            title={normalizeProviderMessage(item.reason)}
                          >
                            {normalizeProviderMessage(item.reason)}
                          </div>
                          <div className="mt-1 truncate text-[11px] text-muted-foreground">
                            Session {item.last_session_id || 'n/a'} | cycle {item.last_cycle_index ?? 0}
                          </div>
                        </div>

                        <div className="text-[11px] leading-5 text-muted-foreground">
                          <div>First: {formatDateTime(item.first_seen_at)}</div>
                          <div>Last: {formatDateTime(item.last_seen_at)}</div>
                          <div>Updated: {formatDateTime(item.updated_at)}</div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <a
                            href={item.detail_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                          >
                            Original
                            <ExternalLink size={12} />
                          </a>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
