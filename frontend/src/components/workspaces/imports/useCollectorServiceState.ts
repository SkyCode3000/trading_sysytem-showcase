import { useCallback, useState } from 'react'
import { api, type TradingViewCollectorServiceSnapshot } from '../../../lib/api'
import {
  buildCollectorServiceMessage,
  deriveCollectorServiceStatus,
  isCollectorConnectivityError,
  type CollectorServiceStatus,
} from './utils'

export function useCollectorServiceState() {
  const [collectorServiceSnapshot, setCollectorServiceSnapshot] =
    useState<TradingViewCollectorServiceSnapshot | null>(null)
  const [collectorServiceStatus, setCollectorServiceStatus] =
    useState<CollectorServiceStatus>('unknown')
  const [collectorServiceCheckedAt, setCollectorServiceCheckedAt] = useState<number | null>(null)
  const [collectorServiceMessage, setCollectorServiceMessage] = useState<string | null>(null)
  const [collectorServicePinging, setCollectorServicePinging] = useState(false)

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

  return {
    collectorServiceSnapshot,
    collectorServiceStatus,
    collectorServiceCheckedAt,
    collectorServiceMessage,
    collectorServicePinging,
    applyCollectorServiceSnapshot,
    markCollectorServiceConnected,
    markCollectorServiceDisconnected,
    reportCollectorServiceError,
    pingCollectorService,
    refreshCollectorServiceControl,
    ensureCollectorServiceOnline,
  }
}
