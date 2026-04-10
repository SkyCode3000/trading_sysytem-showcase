import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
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
import { CollectorPanel } from './imports/CollectorPanel'
import { CorpusTable } from './imports/CorpusTable'
import { DebugRunPanel } from './imports/DebugRunPanel'
import { ImportsHeader } from './imports/ImportsHeader'
import { useCorpusViewState } from './imports/useCorpusViewState'
import {
  buildCollectorServiceMessage,
  collectorBadge,
  collectorServiceBadge,
  deriveCollectorServiceStatus,
  formatDateTime,
  formatShortStatus,
  isActiveCompileStatus,
  isCollectorActive,
  isCollectorConnectivityError,
  isTradingViewRunActive,
  mergeCompileStatusIntoImport,
  tradingViewRunBadge,
  type CollectorRunMode,
  type CollectorScope,
  type CollectorServiceStatus,
  type CollectorSortMode,
  type CorpusView,
  type HealthFilter,
  type ImportsWorkspaceTab,
  upsertIgnoredAttempt,
  upsertImportedStrategy,
} from './imports/utils'

type ImportedScriptsWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenLibrary?: () => void
}

const toSavedStrategy = (strategy: StrategyResponse) => ({
  id: strategy.id,
  name: strategy.name,
  code: strategy.code,
  createdAt: strategy.created_at,
  updatedAt: strategy.updated_at,
})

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
  const [activeTab, setActiveTab] = useState<ImportsWorkspaceTab>('debug')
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

  const { visibleRows, importsStats, nextIssue, virtualItems } = useCorpusViewState(
    {
      imports,
      ignoredAttempts,
      corpusView,
      healthFilter,
      deferredQuery,
      scrollTop,
      viewportHeight,
    },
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
  const debugRunSummary = runSnapshot?.strategy_name
    ? `${runSnapshot.strategy_name} | ${formatShortStatus(runSnapshot.status)}`
    : 'No active compare run'
  const debugCaptureSummary = runSnapshot?.screenshot_path
    ? `Ready | ${tradingViewRunScreenshotName ?? 'screenshot captured'}`
    : runSnapshot
      ? 'Pending screenshot'
      : 'No screenshot yet'
  const debugGoldenSummary = runSnapshot?.report_path
    ? 'Report ready | golden slot available'
    : runSnapshot
      ? 'Awaiting report for compare'
      : 'No golden comparison yet'

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <ImportsHeader
          loading={loading}
          collectorLoading={collectorLoading}
          batchQueueingScope={batchQueueingScope}
          hasNextIssue={nextIssue !== null}
          onReload={() => void refreshWorkspace()}
          onRecheckIncorrect={() => void handleBatchRecheck('incorrect')}
          onVerifyPending={() => void handleBatchRecheck('pending')}
          onRecheckAll={() => void handleBatchRecheck('all')}
          onOpenNextIssue={openNextIssue}
          onOpenLibrary={onOpenLibrary}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          importsStats={importsStats}
        />

        {activeTab === 'collector' ? (
          <CollectorPanel
            collectorBadgeState={collectorBadgeState}
            collectorServiceBadgeState={collectorServiceBadgeState}
            collectorSnapshot={collectorSnapshot}
            collectorLogs={collectorLogs}
            collectorCurrentAction={collectorCurrentAction}
            collectorServiceStatus={collectorServiceStatus}
            collectorServiceSummary={collectorServiceSummary}
            collectorServiceControlSummary={collectorServiceControlSummary}
            collectorServiceMessage={collectorServiceMessage ?? buildCollectorServiceMessage()}
            collectorServicePinging={collectorServicePinging}
            collectorServiceCommand={collectorServiceCommand}
            collectorSubmitting={collectorSubmitting}
            collectorCanResume={collectorCanResume}
            collectorActive={collectorActive}
            collectorScope={collectorScope}
            collectorSortMode={collectorSortMode}
            collectorRunMode={collectorRunMode}
            pagesPerFeed={pagesPerFeed}
            setCollectorScope={setCollectorScope}
            setCollectorSortMode={setCollectorSortMode}
            setCollectorRunMode={setCollectorRunMode}
            setPagesPerFeed={setPagesPerFeed}
            onStartCollectorService={() => void handleStartCollectorService()}
            onPingCollectorService={() => void pingCollectorService()}
            onStopCollectorService={() => void handleStopCollectorService()}
            onStartCollector={() => void handleStartCollector()}
            onStopCollector={() => void handleStopCollector()}
            collectorEndpoint={TV_COLLECTOR_API_BASE_URL}
          />
        ) : null}

        {activeTab === 'debug' ? (
          <DebugRunPanel
            runSnapshot={runSnapshot}
            tradingViewRunBadgeState={tradingViewRunBadgeState}
            tradingViewRunLogs={tradingViewRunLogs}
            tradingViewRunCurrentAction={tradingViewRunCurrentAction}
            runSymbol={runSymbol}
            runTimeframe={runTimeframe}
            setRunSymbol={setRunSymbol}
            setRunTimeframe={setRunTimeframe}
            runStopping={runStopping}
            tradingViewRunActive={tradingViewRunActive}
            onStopTradingViewRun={() => void handleStopTradingViewRun()}
            debugCaptureSummary={debugCaptureSummary}
            debugGoldenSummary={debugGoldenSummary}
            debugRunSummary={debugRunSummary}
            tradingViewRunScreenshotUrl={tradingViewRunScreenshotUrl}
            tradingViewRunScreenshotName={tradingViewRunScreenshotName}
          />
        ) : null}

        {activeTab === 'debug' ? (
          <CorpusTable
            visibleRows={visibleRows}
            virtualItems={virtualItems}
            collectorActive={collectorActive}
            corpusView={corpusView}
            setCorpusView={setCorpusView}
            healthFilter={healthFilter}
            setHealthFilter={setHealthFilter}
            query={query}
            setQuery={setQuery}
            workspaceError={workspaceError}
            listViewportRef={listViewportRef}
            openingId={openingId}
            queueingIds={queueingIds}
            runSubmittingId={runSubmittingId}
            runSnapshot={runSnapshot}
            runSymbol={runSymbol}
            runTimeframe={runTimeframe}
            onRecheck={(strategyId) => void handleRecheck(strategyId)}
            onOpenStrategyInStudio={(strategyId) => void openStrategyInStudio(strategyId)}
            onStartTradingViewRun={(strategyId) => void handleStartTradingViewRun(strategyId)}
          />
        ) : null}
      </div>
    </main>
  )
}
