import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  api,
  type TradingViewCollectorSnapshot,
  type TradingViewIgnoredAttempt,
  type TradingViewImportedScript,
  type TradingViewRunSnapshot,
} from '../../../lib/api'
import {
  isActiveCompileStatus,
  isCollectorActive,
  isCollectorConnectivityError,
  isTradingViewRunActive,
  upsertIgnoredAttempt,
  upsertImportedStrategy,
  type CollectorRunMode,
  type CollectorScope,
  type CollectorSortMode,
} from './utils'
import {
  getErrorStatus,
  normalizeImportsCursorMs,
} from './remoteStateHelpers'
import { useImportsRemoteDerivedState } from './useImportsRemoteDerivedState'
import { useImportsRemoteEvents } from './useImportsRemoteEvents'
import { useImportsRemotePolling } from './useImportsRemotePolling'
import { useImportsCompileQueueActions } from './useImportsCompileQueueActions'
import { useTradingViewRunControls } from './useTradingViewRunControls'
import { useCollectorServiceCommands } from './useCollectorServiceCommands'
import { useCollectorServiceState } from './useCollectorServiceState'
import { useTradingViewCollectorControls } from './useTradingViewCollectorControls'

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
  const [imports, setImports] = useState<TradingViewImportedScript[]>([])
  const [importsCursorMs, setImportsCursorMs] = useState<number | null>(null)
  const [importsUpdatesSupported, setImportsUpdatesSupported] = useState(true)
  const [ignoredAttempts, setIgnoredAttempts] = useState<TradingViewIgnoredAttempt[]>([])
  const [collectorSnapshot, setCollectorSnapshot] = useState<TradingViewCollectorSnapshot | null>(
    null,
  )
  const [runSnapshot, setRunSnapshot] = useState<TradingViewRunSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [collectorLoading, setCollectorLoading] = useState(false)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const {
    collectorServiceSnapshot,
    collectorServiceStatus,
    collectorServiceCheckedAt,
    collectorServiceMessage,
    collectorServicePinging,
    applyCollectorServiceSnapshot,
    markCollectorServiceConnected,
    reportCollectorServiceError,
    pingCollectorService,
    refreshCollectorServiceControl,
    ensureCollectorServiceOnline,
  } = useCollectorServiceState()

  const applyImportsResponse = useCallback((items: TradingViewImportedScript[], cursorMs?: number) => {
    setImports(items)
    const nextCursorMs = normalizeImportsCursorMs(cursorMs)
    setImportsCursorMs(nextCursorMs)
    setImportsUpdatesSupported(nextCursorMs !== null)
  }, [])

  const reportCorpusRequestError = useCallback(
    (error: unknown, fallbackMessage: string, options?: { silent?: boolean }) => {
      if (isCollectorConnectivityError(error)) {
        reportCollectorServiceError(error)
        return
      }
      if (options?.silent) return
      setWorkspaceError(error instanceof Error ? error.message : fallbackMessage)
    },
    [reportCollectorServiceError],
  )

  const refreshCorpus = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true)
        setWorkspaceError(null)
      }
      try {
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
      } catch (error) {
        reportCorpusRequestError(
          error,
          'Failed to load imported TradingView scripts.',
          options,
        )
      } finally {
        if (!options?.silent) {
          setLoading(false)
        }
      }
    },
    [
      importsCursorMs,
      importsUpdatesSupported,
      applyImportsResponse,
      reportCorpusRequestError,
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
      const [importsResult, ignoredResult, runResult] = await Promise.allSettled([
        api.tradingviewListImports(),
        api.tradingviewListIgnoredAttempts(),
        api.tradingviewRunStatus(),
      ])

      if (importsResult.status === 'fulfilled') {
        applyImportsResponse(importsResult.value.items, importsResult.value.cursor_ms)
      } else {
        reportCorpusRequestError(
          importsResult.reason,
          'Failed to load imported TradingView scripts.',
        )
      }

      if (ignoredResult.status === 'fulfilled') {
        setIgnoredAttempts(ignoredResult.value.items)
      } else {
        reportCorpusRequestError(
          ignoredResult.reason,
          'Failed to load ignored TradingView import attempts.',
        )
      }

      if (serviceSnapshot?.reachable) {
        try {
          const collectorResponse = await api.tradingviewCollectorStatus()
          setCollectorSnapshot(collectorResponse.snapshot)
          markCollectorServiceConnected()
        } catch (error) {
          reportCollectorServiceError(error)
        }
      } else {
        setCollectorSnapshot(null)
      }

      if (runResult.status === 'fulfilled') {
        setRunSnapshot(runResult.value.snapshot)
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
    reportCorpusRequestError,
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

  const {
    collectorServiceCommand,
    handleStartCollectorService,
    handleStopCollectorService,
  } = useCollectorServiceCommands({
    applyCollectorServiceSnapshot,
    refreshCollectorStatus,
    refreshCorpus,
    setCollectorSnapshot,
    setWorkspaceError,
  })

  const {
    collectorSubmitting,
    handleStartCollector,
    handleStopCollector,
  } = useTradingViewCollectorControls({
    collectorScope,
    collectorSortMode,
    collectorRunMode,
    pagesPerFeed,
    ensureCollectorServiceOnline,
    markCollectorServiceConnected,
    refreshCorpus,
    reportCollectorServiceError,
    setCollectorSnapshot,
    setWorkspaceError,
  })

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
