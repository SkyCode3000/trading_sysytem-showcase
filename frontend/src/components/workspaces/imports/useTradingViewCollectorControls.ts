import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type TradingViewCollectorSnapshot } from '../../../lib/api'
import { buildCollectorStartConfig } from './remoteStateHelpers'
import {
  isCollectorConnectivityError,
  type CollectorRunMode,
  type CollectorScope,
  type CollectorSortMode,
} from './utils'

type UseTradingViewCollectorControlsArgs = {
  collectorScope: CollectorScope
  collectorSortMode: CollectorSortMode
  collectorRunMode: CollectorRunMode
  pagesPerFeed: string
  ensureCollectorServiceOnline: () => Promise<boolean>
  markCollectorServiceConnected: () => void
  refreshCorpus: (options?: { silent?: boolean }) => Promise<void>
  reportCollectorServiceError: (error: unknown) => void
  setCollectorSnapshot: Dispatch<SetStateAction<TradingViewCollectorSnapshot | null>>
  setWorkspaceError: Dispatch<SetStateAction<string | null>>
}

export function useTradingViewCollectorControls({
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
}: UseTradingViewCollectorControlsArgs) {
  const [collectorSubmitting, setCollectorSubmitting] = useState<'start' | 'stop' | null>(null)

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
        setWorkspaceError(error instanceof Error ? error.message : 'Failed to start TradingView collector.')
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
    setCollectorSnapshot,
    setWorkspaceError,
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
        setWorkspaceError(error instanceof Error ? error.message : 'Failed to stop TradingView collector.')
      }
    } finally {
      setCollectorSubmitting((current) => (current === 'stop' ? null : current))
    }
  }, [
    ensureCollectorServiceOnline,
    markCollectorServiceConnected,
    reportCollectorServiceError,
    setCollectorSnapshot,
    setWorkspaceError,
  ])

  return {
    collectorSubmitting,
    handleStartCollector,
    handleStopCollector,
  }
}
