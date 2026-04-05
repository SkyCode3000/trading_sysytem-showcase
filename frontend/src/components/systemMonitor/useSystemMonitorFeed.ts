import { useEffect, useRef, useState } from 'react'
import { refreshAccessToken } from '../../lib/api'
import { authTokens } from '../../lib/authTokens'
import type { SystemMonitorSample, SystemMonitorSnapshot } from '../../lib/systemMonitor'
import { gatewaySocket } from '../../lib/wsGatewaySocket'

type SystemMonitorFeedState = {
  connected: boolean
  error: string | null
  snapshot: SystemMonitorSnapshot | null
  latest: SystemMonitorSample | null
  history: SystemMonitorSample[]
}

const DEFAULT_MAX_POINTS = 240

export function useSystemMonitorFeed(): SystemMonitorFeedState {
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<SystemMonitorSnapshot | null>(null)
  const [latest, setLatest] = useState<SystemMonitorSample | null>(null)
  const [history, setHistory] = useState<SystemMonitorSample[]>([])
  const maxPointsRef = useRef(DEFAULT_MAX_POINTS)

  useEffect(() => {
    let cancelled = false

    const subscribe = async () => {
      await refreshAccessToken().catch(() => null)
      if (cancelled) return
      gatewaySocket.subscribeSystemMonitor(
        () => authTokens.getAccessToken(),
        {
          onOpen: () => {
            if (!cancelled) {
              setConnected(true)
            }
          },
          onClose: () => {
            if (!cancelled) {
              setConnected(false)
            }
          },
          onError: (message) => {
            if (!cancelled) {
              setError(message)
            }
          },
          onSnapshot: (nextSnapshot) => {
            if (cancelled) return
            maxPointsRef.current = nextSnapshot.max_points || DEFAULT_MAX_POINTS
            setSnapshot(nextSnapshot)
            setLatest(nextSnapshot.latest ?? nextSnapshot.history.at(-1) ?? null)
            setHistory(nextSnapshot.history ?? [])
            setError(null)
          },
          onUpdate: (sample) => {
            if (cancelled) return
            setLatest(sample)
            setHistory((prev) => {
              const next = prev.length > 0 && prev[prev.length - 1]?.timestamp === sample.timestamp
                ? [...prev.slice(0, -1), sample]
                : [...prev, sample]
              const overflow = next.length - maxPointsRef.current
              return overflow > 0 ? next.slice(overflow) : next
            })
          },
        }
      )
    }

    void subscribe()

    return () => {
      cancelled = true
      gatewaySocket.unsubscribeSystemMonitor()
    }
  }, [])

  return { connected, error, snapshot, latest, history }
}
