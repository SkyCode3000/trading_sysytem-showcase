import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  api,
  type TradingViewCollectorServiceSnapshot,
  type TradingViewCollectorSnapshot,
  type TradingViewIgnoredAttempt,
  type TradingViewImportedStrategy,
  type TradingViewRunSnapshot,
} from '../../../lib/api'
import {
  buildCollectorServiceMessage,
  deriveCollectorServiceStatus,
  isActiveCompileStatus,
  isCollectorActive,
  isCollectorConnectivityError,
  isTradingViewRunActive,
  upsertIgnoredAttempt,
  upsertImportedStrategy,
  type CollectorRunMode,
  type CollectorScope,
  type CollectorServiceStatus,
  type CollectorSortMode,
} from './utils'
import {
  buildCollectorStartConfig,
  getErrorStatus,
  normalizeImportsCursorMs,
} from './remoteStateHelpers'
import { useImportsRemoteDerivedState } from './useImportsRemoteDerivedState'
import { useImportsRemoteEvents } from './useImportsRemoteEvents'
import { useImportsRemotePolling } from './useImportsRemotePolling'
import { useImportsCompileQueueActions } from './useImportsCompileQueueActions'
import { useTradingViewRunControls } from './useTradingViewRunControls'

type UseImportsRemoteStateArgs = {
  collectorScope: CollectorScope
  collectorSortMode: CollectorSortMode
  collectorRunMode: CollectorRunMode
  pagesPerFeed: string
  runSymbol: string
  runTimeframe: string
}

export function useImportsRemoteState({
  collectorScope,
  collectorSortMode,
  collectorRunMode,
  pagesPerFeed,
  runSymbol,
  runTimeframe,
}: UseImportsRemoteStateArgs) {
  const [imports, setImports] = useState<TradingViewImportedStrategy[]>([])
  const [importsCursorMs, setImportsCursorMs] = useState<number | null>(null)
  const [importsUpdatesSupported, setImportsUpdatesSupported] = useState(true)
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
  const [collectorSubmitting, setCollectorSubmitting] = useState<'start' | 'stop' | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)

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

  const applyImportsResponse = useCallback((items: TradingViewImportedStrategy[], cursorMs?: number) => {
    setImports(items)
    const nextCursorMs = normalizeImportsCursorMs(cursorMs)
    setImportsCursorMs(nextCursorMs)
    setImportsUpdatesSupported(nextCursorMs !== null)
  }, [])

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

  const refreshCorpus = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true)
        setWorkspaceError(null)
      }
      try {
        const collectorOnline = await ensureCollectorServiceOnline(options)
        if (!collectorOnline) return
        if (options?.silent && importsUpdatesSupported && importsCursorMs !== null) {
          try {
            const importsResponse = await api.tradingviewListImportUpdates(importsCursorMs)
            if (importsResponse.items.length > 0) {
              setImports((current) =>
                importsResponse.items.reduce(
                  (next, item) => upsertImportedStrategy(next, item),
                  current,
                ),
              )
            }
            setImportsCursorMs(
              normalizeImportsCursorMs(importsResponse.cursor_ms) ?? importsCursorMs,
            )
          } catch (error) {
            const status = getErrorStatus(error)
            if (status !== 404 && status !== 400) {
              throw error
            }
            setImportsUpdatesSupported(false)
            const [importsResponse, ignoredResponse] = await Promise.all([
              api.tradingviewListImports(),
              api.tradingviewListIgnoredAttempts(),
            ])
            applyImportsResponse(importsResponse.items, importsResponse.cursor_ms)
            setIgnoredAttempts(ignoredResponse.items)
          }
        } else {
          const [importsResponse, ignoredResponse] = await Promise.all([
            api.tradingviewListImports(),
            api.tradingviewListIgnoredAttempts(),
          ])
          applyImportsResponse(importsResponse.items, importsResponse.cursor_ms)
          setIgnoredAttempts(ignoredResponse.items)
        }
        markCollectorServiceConnected()
      } catch (error) {
        reportCollectorServiceError(error)
      } finally {
        if (!options?.silent) {
          setLoading(false)
        }
      }
    },
    [
      ensureCollectorServiceOnline,
      importsCursorMs,
      importsUpdatesSupported,
      markCollectorServiceConnected,
      applyImportsResponse,
      reportCollectorServiceError,
    ],
  )

  const refreshCollectorStatus = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setCollectorLoading(true)
      }
      try {
        const collectorOnline = await ensureCollectorServiceOnline(options)
        if (!collectorOnline) return
        const response = await api.tradingviewCollectorStatus(importsCursorMs)
        setCollectorSnapshot(response.snapshot)
        if (Array.isArray(response.import_updates) && response.import_updates.length > 0) {
          setImports((current) =>
            response.import_updates!.reduce((next, item) => upsertImportedStrategy(next, item), current),
          )
        }
        if (Array.isArray(response.ignored_updates) && response.ignored_updates.length > 0) {
          setIgnoredAttempts((current) =>
            response.ignored_updates!.reduce(
              (next, item) => upsertIgnoredAttempt(next, item),
              current,
            ),
          )
        }
        if (typeof response.cursor_ms === 'number' && Number.isFinite(response.cursor_ms)) {
          setImportsCursorMs(response.cursor_ms)
        }
        markCollectorServiceConnected()
      } catch (error) {
        reportCollectorServiceError(error)
      } finally {
        if (!options?.silent) {
          setCollectorLoading(false)
        }
      }
    },
    [
      ensureCollectorServiceOnline,
      importsCursorMs,
      markCollectorServiceConnected,
      reportCollectorServiceError,
    ],
  )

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
          applyImportsResponse(importsResult.value.items, importsResult.value.cursor_ms)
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
  }, [
    applyImportsResponse,
    markCollectorServiceConnected,
    refreshCollectorServiceControl,
    reportCollectorServiceError,
  ])

  useEffect(() => {
    void refreshWorkspace()
  }, [refreshWorkspace])

  useEffect(() => {
    void refreshCollectorServiceControl({ silent: true })
  }, [refreshCollectorServiceControl])

  useImportsRemoteEvents({
    markCollectorServiceConnected,
    setCollectorSnapshot,
    setIgnoredAttempts,
    setImports,
    setRunSnapshot,
  })

  const hasActiveCompiles = useMemo(
    () => imports.some((item) => isActiveCompileStatus(item.engine_last_status)),
    [imports],
  )
  const collectorServiceConnected = collectorServiceStatus === 'connected'
  const collectorActive = collectorServiceConnected && isCollectorActive(collectorSnapshot)
  const tradingViewRunActive = isTradingViewRunActive(runSnapshot)
  const collectorCanResume = collectorServiceConnected && collectorSnapshot?.status === 'stopped'

  useImportsRemotePolling({
    collectorActive,
    collectorServiceStatus,
    hasActiveCompiles,
    importsUpdatesSupported,
    refreshCollectorServiceControl,
    refreshCollectorStatus,
    refreshCorpus,
    refreshRunStatus,
    tradingViewRunActive,
  })

  const { queueingIds, batchQueueingScope, handleRecheck, handleBatchRecheck } =
    useImportsCompileQueueActions({
      setImports,
      setWorkspaceError,
    })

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
      const response = await api.tradingviewStartCollector(
        buildCollectorStartConfig({
          collectorScope,
          collectorSortMode,
          collectorRunMode,
          pagesPerFeed,
        }),
      )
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

  const {
    runSubmittingId,
    runStopping,
    handleStartTradingViewRun,
    handleStopTradingViewRun,
  } = useTradingViewRunControls({
    runSymbol,
    runTimeframe,
    setRunSnapshot,
    setWorkspaceError,
  })

  const derivedState = useImportsRemoteDerivedState({
    collectorServiceCheckedAt,
    collectorServicePinging,
    collectorServiceSnapshot,
    collectorServiceStatus,
    collectorSnapshot,
    runSnapshot,
  })

  return {
    imports,
    ignoredAttempts,
    collectorSnapshot,
    runSnapshot,
    loading,
    collectorLoading,
    collectorServiceSnapshot,
    collectorServiceStatus,
    collectorServiceMessage,
    collectorServicePinging,
    collectorServiceCommand,
    queueingIds,
    batchQueueingScope,
    collectorSubmitting,
    runSubmittingId,
    runStopping,
    workspaceError,
    setWorkspaceError,
    collectorActive,
    tradingViewRunActive,
    collectorCanResume,
    ...derivedState,
    refreshWorkspace,
    pingCollectorService,
    handleRecheck,
    handleBatchRecheck,
    handleStartCollectorService,
    handleStopCollectorService,
    handleStartCollector,
    handleStopCollector,
    handleStartTradingViewRun,
    handleStopTradingViewRun,
  }
}
