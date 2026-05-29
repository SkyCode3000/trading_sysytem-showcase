import { useEffect, useRef, useState } from 'react'
import { refreshAccessToken } from '../../../lib/api'
import { authTokens } from '../../../lib/authTokens'
import type {
  ServerLogEntry,
  ServerLogSnapshot,
  SqlQueryEntry,
  SqlQuerySnapshot,
} from '../../../lib/observability'
import { gatewaySocket } from '../../../lib/wsGatewaySocket'

type FeedState<TEntry, TSnapshot> = {
  connected: boolean
  error: string | null
  snapshot: TSnapshot | null
  entries: TEntry[]
  limit: number
}

const DEFAULT_LIMIT = 1_000

const appendBounded = <TEntry extends { id: number }>(
  entries: TEntry[],
  entry: TEntry,
  limit: number,
) => {
  const withoutDuplicate = entries.filter((item) => item.id !== entry.id)
  const next = [...withoutDuplicate, entry]
  const overflow = next.length - limit
  return overflow > 0 ? next.slice(overflow) : next
}

export function useServerLogsFeed(): FeedState<ServerLogEntry, ServerLogSnapshot> {
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<ServerLogSnapshot | null>(null)
  const [entries, setEntries] = useState<ServerLogEntry[]>([])
  const limitRef = useRef(DEFAULT_LIMIT)

  useEffect(() => {
    let cancelled = false

    const subscribe = async () => {
      await refreshAccessToken().catch(() => null)
      if (cancelled) return
      gatewaySocket.subscribeServerLogs(
        () => authTokens.getAccessToken(),
        {
          onOpen: () => {
            if (!cancelled) setConnected(true)
          },
          onClose: () => {
            if (!cancelled) setConnected(false)
          },
          onError: (message) => {
            if (!cancelled) setError(message)
          },
          onSnapshot: (nextSnapshot) => {
            if (cancelled) return
            limitRef.current = nextSnapshot.limit || DEFAULT_LIMIT
            setSnapshot(nextSnapshot)
            setEntries(nextSnapshot.entries ?? [])
            setError(null)
          },
          onEntry: (entry) => {
            if (cancelled) return
            setEntries((current) => appendBounded(current, entry, limitRef.current))
          },
        },
      )
    }

    void subscribe()

    return () => {
      cancelled = true
      gatewaySocket.unsubscribeServerLogs()
    }
  }, [])

  return { connected, error, snapshot, entries, limit: limitRef.current }
}

export function useSqlQueriesFeed(): FeedState<SqlQueryEntry, SqlQuerySnapshot> {
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<SqlQuerySnapshot | null>(null)
  const [entries, setEntries] = useState<SqlQueryEntry[]>([])
  const limitRef = useRef(DEFAULT_LIMIT)

  useEffect(() => {
    let cancelled = false

    const subscribe = async () => {
      await refreshAccessToken().catch(() => null)
      if (cancelled) return
      gatewaySocket.subscribeSqlQueries(
        () => authTokens.getAccessToken(),
        {
          onOpen: () => {
            if (!cancelled) setConnected(true)
          },
          onClose: () => {
            if (!cancelled) setConnected(false)
          },
          onError: (message) => {
            if (!cancelled) setError(message)
          },
          onSnapshot: (nextSnapshot) => {
            if (cancelled) return
            limitRef.current = nextSnapshot.limit || DEFAULT_LIMIT
            setSnapshot(nextSnapshot)
            setEntries(nextSnapshot.entries ?? [])
            setError(null)
          },
          onEntry: (entry) => {
            if (cancelled) return
            setEntries((current) => appendBounded(current, entry, limitRef.current))
          },
        },
      )
    }

    void subscribe()

    return () => {
      cancelled = true
      gatewaySocket.unsubscribeSqlQueries()
    }
  }, [])

  return { connected, error, snapshot, entries, limit: limitRef.current }
}
