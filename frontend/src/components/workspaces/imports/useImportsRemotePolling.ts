import { useEffect } from 'react'
import type { CollectorServiceStatus } from './utils'

type SilentRefresh = (options?: { silent?: boolean }) => unknown

type UseImportsRemotePollingArgs = {
  collectorActive: boolean
  collectorServiceStatus: CollectorServiceStatus
  hasActiveCompiles: boolean
  importsUpdatesSupported: boolean
  refreshCollectorServiceControl: SilentRefresh
  refreshCollectorStatus: SilentRefresh
  refreshCorpus: SilentRefresh
  refreshRunStatus: SilentRefresh
  tradingViewRunActive: boolean
}

export function useImportsRemotePolling({
  collectorActive,
  collectorServiceStatus,
  hasActiveCompiles,
  importsUpdatesSupported,
  refreshCollectorServiceControl,
  refreshCollectorStatus,
  refreshCorpus,
  refreshRunStatus,
  tradingViewRunActive,
}: UseImportsRemotePollingArgs) {
  useEffect(() => {
    if (!hasActiveCompiles && !collectorActive) return
    const refreshIntervalMs = importsUpdatesSupported ? 60000 : 15000
    const timer = window.setInterval(() => {
      void refreshCorpus({ silent: true })
    }, refreshIntervalMs)
    return () => window.clearInterval(timer)
  }, [collectorActive, hasActiveCompiles, importsUpdatesSupported, refreshCorpus])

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
}
